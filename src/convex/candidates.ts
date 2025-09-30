import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Id } from "./_generated/dataModel";

// Create a new candidate session
export const createCandidate = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    sessionId: v.string(),
    resumeStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const candidateId = await ctx.db.insert("candidates", {
      name: args.name,
      email: args.email,
      phone: args.phone,
      sessionId: args.sessionId,
      resumeStorageId: args.resumeStorageId,
      status: "not_started",
      currentQuestionIndex: 0,
      startedAt: Date.now(),
    });

    // Add welcome message
    await ctx.db.insert("chatMessages", {
      candidateId,
      type: "system",
      content: `Welcome ${args.name}! I'm your AI interview assistant. We'll be conducting a technical interview for a Full Stack Developer position. You'll answer 6 questions: 2 Easy (20s each), 2 Medium (60s each), and 2 Hard (120s each). Are you ready to begin?`,
      timestamp: Date.now(),
    });

    return candidateId;
  },
});

// Get candidate by session ID
export const getCandidateBySession = query({
  args: { sessionId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("candidates")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .unique();
  },
});

// Get candidate by ID
export const getCandidate = query({
  args: { candidateId: v.id("candidates") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.candidateId);
  },
});

// Update candidate status
export const updateCandidateStatus = mutation({
  args: {
    candidateId: v.id("candidates"),
    status: v.union(v.literal("not_started"), v.literal("in_progress"), v.literal("paused"), v.literal("completed")),
    currentQuestionIndex: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const updates: any = { status: args.status };
    
    if (args.currentQuestionIndex !== undefined) {
      updates.currentQuestionIndex = args.currentQuestionIndex;
    }

    if (args.status === "in_progress" && !updates.startedAt) {
      updates.startedAt = Date.now();
    }
    
    if (args.status === "completed") {
      updates.completedAt = Date.now();
    }
    
    if (args.status === "paused") {
      updates.pausedAt = Date.now();
    }

    await ctx.db.patch(args.candidateId, updates);
  },
});

// Update final score and summary
export const updateFinalResults = mutation({
  args: {
    candidateId: v.id("candidates"),
    finalScore: v.number(),
    finalSummary: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.candidateId, {
      finalScore: args.finalScore,
      finalSummary: args.finalSummary,
      status: "completed",
      completedAt: Date.now(),
    });
  },
});

// Get all candidates for dashboard
export const getAllCandidates = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("candidates")
      .order("desc")
      .collect();
  },
});

// Search candidates
export const searchCandidates = query({
  args: { searchTerm: v.string() },
  handler: async (ctx, args) => {
    const allCandidates = await ctx.db.query("candidates").collect();
    
    if (!args.searchTerm.trim()) {
      return allCandidates;
    }

    const searchLower = args.searchTerm.toLowerCase();
    return allCandidates.filter(candidate => 
      candidate.name.toLowerCase().includes(searchLower) ||
      candidate.email.toLowerCase().includes(searchLower) ||
      candidate.phone.includes(args.searchTerm)
    );
  },
});
