import type { Id } from "./common";

export const AI_PROVIDER_IDS = ["gemini", "openai"] as const;
export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

/**
 * A workspace's own AI key (bring your own key). `encryptedApiKey` holds AES-256-GCM ciphertext; the
 * key is verified with a test request before it is stored.
 */
export interface WorkspaceAISettingsRecord {
  id: Id;
  workspaceId: Id;
  provider: AIProviderId;
  /** Null: the provider's default model. */
  model: string | null;
  encryptedApiKey: string;
  verifiedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Where the AI key used for a workspace comes from. */
export type AIKeySource = "workspace" | "server";

/** Browser-safe AI status of a workspace. Never contains key material. */
export interface WorkspaceAISummary {
  /** The key scoring and reply drafts use: the workspace's own, else the server's, else none. */
  active: { source: AIKeySource; provider: AIProviderId; model: string } | null;
  workspaceKey: {
    provider: AIProviderId;
    /** The configured model; null means the provider's default (`active.model`). */
    model: string | null;
    verifiedAt: Date;
    updatedAt: Date;
  } | null;
  /** The deployment-wide key from the environment, if any. */
  serverKey: { provider: AIProviderId; model: string } | null;
}

export const INTENT_CATEGORIES = [
  "active_buying",
  "seeking_recommendation",
  "problem_aware",
  "competitor_comparison",
  "general_discussion",
  "irrelevant",
] as const;
export type IntentCategory = (typeof INTENT_CATEGORIES)[number];

/** Intent scores range from 1 (irrelevant) to 10 (explicit purchase intent). */
export const MIN_INTENT_SCORE = 1;
export const MAX_INTENT_SCORE = 10;

/** AI evaluation of one post against a project. */
export interface IntentAssessment {
  externalId: string;
  intentScore: number;
  intentCategory: IntentCategory;
  intentReason: string;
  painPointSummary: string;
  buyingSignals: string[];
  relevanceSummary: string;
}

export interface AITokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/** Leads scoring at or above this are "high intent" (strong problem/solution-seeking intent). */
export const HIGH_INTENT_THRESHOLD = 7;
