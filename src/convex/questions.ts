import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Id } from "./_generated/dataModel";

// Create a new question
export const createQuestion = mutation({
  args: {
    candidateId: v.id("candidates"),
    questionNumber: v.number(),
    difficulty: v.union(v.literal("easy"), v.literal("medium"), v.literal("hard")),
    questionText: v.string(),
    timeLimit: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("questions", {
      candidateId: args.candidateId,
      questionNumber: args.questionNumber,
      difficulty: args.difficulty,
      questionText: args.questionText,
      timeLimit: args.timeLimit,
    });
  },
});

// Submit answer to a question
export const submitAnswer = mutation({
  args: {
    questionId: v.id("questions"),
    answer: v.string(),
    timeSpent: v.number(),
    isAutoSubmitted: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.questionId, {
      answer: args.answer,
      timeSpent: args.timeSpent,
      answeredAt: Date.now(),
      isAutoSubmitted: args.isAutoSubmitted || false,
    });
  },
});

// Update AI scoring for a question
export const updateQuestionScore = mutation({
  args: {
    questionId: v.id("questions"),
    aiScore: v.number(),
    aiComment: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.questionId, {
      aiScore: args.aiScore,
      aiComment: args.aiComment,
    });
  },
});

// Get questions for a candidate
export const getQuestionsByCandidate = query({
  args: { candidateId: v.id("candidates") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("questions")
      .withIndex("by_candidate", (q) => q.eq("candidateId", args.candidateId))
      .order("asc")
      .collect();
  },
});

// Get specific question by candidate and number
export const getQuestionByNumber = query({
  args: { 
    candidateId: v.id("candidates"),
    questionNumber: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("questions")
      .withIndex("by_candidate_and_number", (q) => 
        q.eq("candidateId", args.candidateId).eq("questionNumber", args.questionNumber)
      )
      .unique();
  },
});
