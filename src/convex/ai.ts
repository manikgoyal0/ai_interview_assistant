"use node";

/* removed unused OpenAI SDK import */
import { action } from "./_generated/server";
import { api } from "./_generated/api";
import { v } from "convex/values";
import type { Id, Doc } from "./_generated/dataModel";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

async function chatCompletion(
  messages: Array<ChatMessage>,
  maxTokens: number,
): Promise<string> {
  const fetchFn = (globalThis as any).fetch as (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>;

  if (!fetchFn) {
    throw new Error("Fetch is not available in this environment.");
  }

  const res = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ""}`,
      "Content-Type": "application/json",
      "X-Title": "AI Interview Assistant",
    },
    body: JSON.stringify({
      model: "anthropic/claude-3-haiku",
      messages,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenRouter error ${res.status}: ${text}`);
  }

  const data: any = await res.json();
  const content: string =
    data?.choices?.[0]?.message?.content?.trim?.() ??
    data?.choices?.[0]?.delta?.content?.trim?.() ??
    "";

  return content;
}

const difficultyOrder: Array<"easy" | "medium" | "hard"> = ["easy", "easy", "medium", "medium", "hard", "hard"];

export const generateNextQuestion = action({
  args: {
    candidateId: v.id("candidates"),
  },
  handler: async (ctx, args): Promise<
    | { done: true }
    | {
        done: false;
        questionId: Id<"questions">;
        questionNumber: number;
        difficulty: "easy" | "medium" | "hard";
        timeLimit: number;
        questionText: string;
      }
  > => {
    // Load questions
    const existing: Array<Doc<"questions">> = await ctx.runQuery(
      api.questions.getQuestionsByCandidate,
      {
        candidateId: args.candidateId,
      },
    );

    // If there's a latest question without an answer, reuse it instead of generating a new one
    const last: Doc<"questions"> | undefined = existing[existing.length - 1];
    if (last && typeof last.answer === "undefined") {
      return {
        done: false,
        questionId: last._id as Id<"questions">,
        questionNumber: last.questionNumber,
        difficulty: last.difficulty as "easy" | "medium" | "hard",
        timeLimit: last.timeLimit,
        questionText: last.questionText,
      };
    }

    // Determine next question number from answered count only
    const answeredCount: number = existing.filter(
      (q: Doc<"questions">) => typeof q.answer === "string"
    ).length;
    const nextIndex: number = answeredCount + 1;

    if (nextIndex > 6) {
      return { done: true };
    }

    const difficulty: "easy" | "medium" | "hard" = difficultyOrder[nextIndex - 1];
    const timeLimit: number =
      difficulty === "easy" ? 20 : difficulty === "medium" ? 60 : 120;

    // Guard: if a question with this number already exists, return it to avoid duplicates
    const existingSameNumber = await ctx.runQuery(api.questions.getQuestionByNumber, {
      candidateId: args.candidateId,
      questionNumber: nextIndex,
    });
    if (existingSameNumber) {
      return {
        done: false,
        questionId: existingSameNumber._id as Id<"questions">,
        questionNumber: existingSameNumber.questionNumber,
        difficulty: existingSameNumber.difficulty as "easy" | "medium" | "hard",
        timeLimit: existingSameNumber.timeLimit,
        questionText: existingSameNumber.questionText,
      };
    }

    // Prompt for question generation
    const sys = `You are an interviewer. Generate one high-quality, concise technical interview question for a Full Stack (React + Node.js) role.
Constraints:
- Difficulty: ${difficulty.toUpperCase()}
- Ask a single question only, no preface or numbering.
- Avoid code blocks unless necessary; keep it under 2-3 sentences.`;
    const user = `Generate the question now.`;

    const completionContent: string = await chatCompletion(
      [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
      180,
    );

    const questionText: string =
      completionContent ||
      "Describe how you would design a scalable REST API in Node.js.";

    const questionId: Id<"questions"> = await ctx.runMutation(api.questions.createQuestion, {
      candidateId: args.candidateId,
      questionNumber: nextIndex,
      difficulty,
      questionText,
      timeLimit,
    });

    await ctx.runMutation(api.chatMessages.addMessage, {
      candidateId: args.candidateId,
      type: "assistant",
      content: `Question ${nextIndex} (${difficulty}): ${questionText}`,
      questionNumber: nextIndex,
    });

    // Move candidate to in_progress and update index
    await ctx.runMutation(api.candidates.updateCandidateStatus, {
      candidateId: args.candidateId,
      status: "in_progress",
      currentQuestionIndex: nextIndex - 1,
    });

    return { done: false, questionId, questionNumber: nextIndex, difficulty, timeLimit, questionText };
  },
});

export const scoreAnswer = action({
  args: {
    questionId: v.id("questions"),
    answer: v.string(),
  },
  handler: async (ctx, args): Promise<{ score: number; comment: string }> => {
    // Hard rule: non-answers or "I don't know" → 0 score
    const normalized = args.answer.trim().toLowerCase();
    const isNonAnswer =
      normalized.length < 5 ||
      normalized.includes("don't know") ||
      normalized.includes("dont know") ||
      normalized.includes("do not know") ||
      normalized === "idk" ||
      normalized === "na" ||
      normalized === "n/a";

    if (isNonAnswer) {
      await ctx.runMutation(api.questions.updateQuestionScore, {
        questionId: args.questionId as Id<"questions">,
        aiScore: 0,
        aiComment: "No substantive or incorrect answer provided.",
      });
      return { score: 0, comment: "No substantive or incorrect answer provided." };
    }

    // Strict scoring via AI with explicit zero policy for incorrect
    const sys = `You are a strict interviewer scoring a single answer for a Full Stack (React + Node.js) role.
Rules:
- Return ONLY a JSON object with fields: "score" (0-100 integer) and "comment" (1-2 sentences).
- If the answer is incorrect, irrelevant, or fundamentally wrong, assign score=0.
- Be concise and objective. Do not include anything else beyond the JSON.`;
    const user = `Answer: ${args.answer}`;

    const raw: string = await chatCompletion(
      [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
      200,
    );
    let parsed: { score: number; comment: string } = { score: 0, comment: "Answer evaluated as incorrect." };
    try {
      // Try to find JSON in the response
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const obj = JSON.parse(jsonMatch[0]);
        if (
          typeof obj?.score === "number" &&
          typeof obj?.comment === "string"
        ) {
          const clamped = Math.max(0, Math.min(100, Math.round(obj.score)));
          parsed = { score: clamped, comment: obj.comment };
        }
      }
    } catch {
      // Fallback already set
    }

    await ctx.runMutation(api.questions.updateQuestionScore, {
      questionId: args.questionId as Id<"questions">,
      aiScore: parsed.score,
      aiComment: parsed.comment,
    });

    return parsed;
  },
});

export const finalizeCandidate = action({
  args: { candidateId: v.id("candidates") },
  handler: async (ctx, args): Promise<{ finalScore: number; finalSummary: string }> => {
    const questions: Array<Doc<"questions">> = await ctx.runQuery(
      api.questions.getQuestionsByCandidate,
      {
        candidateId: args.candidateId,
      },
    );

    // Compute average score ignoring undefined
    const scored: Array<Doc<"questions">> = questions.filter(
      (q: Doc<"questions">) => typeof q.aiScore === "number",
    );
    const avg: number =
      scored.length > 0
        ? Math.round(
            scored.reduce(
              (a: number, b: Doc<"questions">) => a + (b.aiScore as number),
              0,
            ) / scored.length,
          )
        : 0;

    // Summarize via AI for interviewer usage only (do not message candidate)
    const sys = `You are summarizing a candidate's interview performance.
Return a concise 3-5 sentence summary referencing strengths, weaknesses, and readiness for a Full Stack (React+Node) role.`;
    const user = `Here are the Q&A with scores:
${questions
  .map(
    (q: Doc<"questions">) =>
      `Q${q.questionNumber} [${q.difficulty}] ${q.questionText}
Answer: ${q.answer ?? "(no answer)"} 
Score: ${q.aiScore ?? "N/A"} 
Comment: ${q.aiComment ?? ""}`,
  )
  .join("\n\n")}
Average score: ${avg}`;

    const summaryContent: string = await chatCompletion(
      [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
      220,
    );

    const summary =
      summaryContent ||
      "Candidate provided reasonable answers; further hands-on validation recommended.";

    await ctx.runMutation(api.candidates.updateFinalResults, {
      candidateId: args.candidateId,
      finalScore: avg,
      finalSummary: summary,
    });

    // IMPORTANT: Do not add the final result to candidate chat anymore.
    // (Interviewer can view results in the dashboard.)

    return { finalScore: avg, finalSummary: summary };
  },
});