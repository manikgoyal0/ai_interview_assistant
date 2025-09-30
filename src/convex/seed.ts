"use node";

import { action } from "./_generated/server";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

export const seedTestData = action({
  args: {},
  handler: async (ctx): Promise<{ created: Array<Id<"candidates">>; timestamp: number }> => {
    const now = Date.now();

    // Helper to create a candidate with basic chat and questions
    async function createCandidate(
      name: string,
      email: string,
      phone: string,
      final?: { score: number; summary: string },
    ): Promise<Id<"candidates">> {
      const candidateId: Id<"candidates"> = await ctx.runMutation(api.candidates.createCandidate, {
        name,
        email,
        phone,
        sessionId: `${name.toLowerCase().replace(/\s+/g, "_")}_${Math.random().toString(36).slice(2)}`,
        resumeStorageId: undefined,
      });

      await ctx.runMutation(api.chatMessages.addMessage, {
        candidateId,
        type: "assistant",
        content: `Welcome ${name}! This is a demo seeded conversation.`,
      });

      // Create a couple of questions with answers and AI scores
      const q1: Id<"questions"> = await ctx.runMutation(api.questions.createQuestion, {
        candidateId,
        questionNumber: 1,
        difficulty: "easy",
        questionText: "Explain the difference between var, let, and const in JavaScript.",
        timeLimit: 20,
      });
      await ctx.runMutation(api.questions.submitAnswer, {
        questionId: q1,
        answer: "Use let/const for block scope; const for immutability; var is function-scoped.",
        timeSpent: 12,
      });
      await ctx.runMutation(api.questions.updateQuestionScore, {
        questionId: q1,
        aiScore: 85,
        aiComment: "Good explanation with correct scoping and usage.",
      });

      const q2: Id<"questions"> = await ctx.runMutation(api.questions.createQuestion, {
        candidateId,
        questionNumber: 2,
        difficulty: "medium",
        questionText:
          "How would you design error handling and logging in a Node.js REST API at scale?",
        timeLimit: 60,
      });
      await ctx.runMutation(api.questions.submitAnswer, {
        questionId: q2,
        answer:
          "Use centralized error middleware, structured logs (JSON), correlation IDs, and levels with transports (e.g., pino/winston) + alerts.",
        timeSpent: 38,
      });
      await ctx.runMutation(api.questions.updateQuestionScore, {
        questionId: q2,
        aiScore: 78,
        aiComment: "Covers key patterns; could mention SLOs and retry/backoff.",
      });

      // Optionally finalize for demo
      if (final) {
        await ctx.runMutation(api.candidates.updateFinalResults, {
          candidateId,
          finalScore: final.score,
          finalSummary: final.summary,
        });
        await ctx.runMutation(api.chatMessages.addMessage, {
          candidateId,
          type: "system",
          content: `Interview complete. Final Score: ${final.score}. Summary: ${final.summary}`,
        });
      }

      return candidateId;
    }

    const a: Id<"candidates"> = await createCandidate(
      "Alice Johnson",
      "alice@example.com",
      "555-2101",
      {
        score: 82,
        summary:
          "Strong fundamentals in JS and backend patterns. Clear communication, good architectural thinking.",
      },
    );
    const b: Id<"candidates"> = await createCandidate(
      "Bob Smith",
      "bob@example.com",
      "555-3434",
      {
        score: 68,
        summary:
          "Understands basics but missed depth on scaling and testing strategy. Potential to improve.",
      },
    );
    const c: Id<"candidates"> = await createCandidate(
      "Carol Lee",
      "carol@example.com",
      "555-9876",
      {
        score: 91,
        summary:
          "Excellent coverage across front-end and back-end topics; concise, practical answers.",
      },
    );

    return { created: [a, b, c], timestamp: now };
  },
});