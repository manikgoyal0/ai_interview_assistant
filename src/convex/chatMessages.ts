import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Id } from "./_generated/dataModel";

// Add a chat message
export const addMessage = mutation({
  args: {
    candidateId: v.id("candidates"),
    type: v.union(v.literal("system"), v.literal("user"), v.literal("assistant")),
    content: v.string(),
    questionNumber: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("chatMessages", {
      candidateId: args.candidateId,
      type: args.type,
      content: args.content,
      timestamp: Date.now(),
      questionNumber: args.questionNumber,
    });
  },
});

// Get chat messages for a candidate
export const getMessagesByCandidate = query({
  args: { candidateId: v.id("candidates") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("chatMessages")
      .withIndex("by_candidate", (q) => q.eq("candidateId", args.candidateId))
      .order("asc")
      .collect();
  },
});

// Get recent messages (for real-time updates)
export const getRecentMessages = query({
  args: { 
    candidateId: v.id("candidates"),
    since: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("chatMessages")
      .withIndex("by_candidate_and_timestamp", (q) => 
        q.eq("candidateId", args.candidateId).gte("timestamp", args.since)
      )
      .order("asc")
      .collect();
  },
});
