import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// default user roles. can add / remove based on the project as needed
export const ROLES = {
  ADMIN: "admin",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.ADMIN),
  v.literal(ROLES.USER),
  v.literal(ROLES.MEMBER),
);
export type Role = Infer<typeof roleValidator>;

// Interview difficulty levels
export const DIFFICULTY_LEVELS = {
  EASY: "easy",
  MEDIUM: "medium", 
  HARD: "hard",
} as const;

export const difficultyValidator = v.union(
  v.literal(DIFFICULTY_LEVELS.EASY),
  v.literal(DIFFICULTY_LEVELS.MEDIUM),
  v.literal(DIFFICULTY_LEVELS.HARD),
);

// Interview status
export const INTERVIEW_STATUS = {
  NOT_STARTED: "not_started",
  IN_PROGRESS: "in_progress",
  PAUSED: "paused",
  COMPLETED: "completed",
} as const;

export const interviewStatusValidator = v.union(
  v.literal(INTERVIEW_STATUS.NOT_STARTED),
  v.literal(INTERVIEW_STATUS.IN_PROGRESS),
  v.literal(INTERVIEW_STATUS.PAUSED),
  v.literal(INTERVIEW_STATUS.COMPLETED),
);

const schema = defineSchema(
  {
    // default auth tables using convex auth.
    ...authTables, // do not remove or modify

    // the users table is the default users table that is brought in by the authTables
    users: defineTable({
      name: v.optional(v.string()), // name of the user. do not remove
      image: v.optional(v.string()), // image of the user. do not remove
      email: v.optional(v.string()), // email of the user. do not remove
      emailVerificationTime: v.optional(v.number()), // email verification time. do not remove
      isAnonymous: v.optional(v.boolean()), // is the user anonymous. do not remove

      role: v.optional(roleValidator), // role of the user. do not remove
    }).index("email", ["email"]), // index for the email. do not remove or modify

    // Candidates table - stores candidate information
    candidates: defineTable({
      name: v.string(),
      email: v.string(),
      phone: v.string(),
      resumeStorageId: v.optional(v.id("_storage")), // File storage ID for resume
      sessionId: v.string(), // Unique session identifier
      status: interviewStatusValidator,
      currentQuestionIndex: v.number(),
      finalScore: v.optional(v.number()),
      finalSummary: v.optional(v.string()),
      startedAt: v.optional(v.number()),
      completedAt: v.optional(v.number()),
      pausedAt: v.optional(v.number()),
    })
      .index("by_session_id", ["sessionId"])
      .index("by_status", ["status"])
      .index("by_email", ["email"]),

    // Interview questions table
    questions: defineTable({
      candidateId: v.id("candidates"),
      questionNumber: v.number(), // 1-6
      difficulty: difficultyValidator,
      questionText: v.string(),
      answer: v.optional(v.string()),
      aiScore: v.optional(v.number()), // 0-100
      aiComment: v.optional(v.string()),
      timeLimit: v.number(), // in seconds
      timeSpent: v.optional(v.number()), // actual time spent
      answeredAt: v.optional(v.number()),
      isAutoSubmitted: v.optional(v.boolean()), // true if time ran out
    })
      .index("by_candidate", ["candidateId"])
      .index("by_candidate_and_number", ["candidateId", "questionNumber"]),

    // Chat messages for the interview conversation
    chatMessages: defineTable({
      candidateId: v.id("candidates"),
      type: v.union(v.literal("system"), v.literal("user"), v.literal("assistant")),
      content: v.string(),
      timestamp: v.number(),
      questionNumber: v.optional(v.number()), // Links to question if applicable
    })
      .index("by_candidate", ["candidateId"])
      .index("by_candidate_and_timestamp", ["candidateId", "timestamp"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;