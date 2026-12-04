export const AI_PROVIDER_IDS = ["gemini", "openai"] as const;
export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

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
