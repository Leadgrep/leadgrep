/**
 * @leadgrep/ai — AI provider adapters (Gemini, OpenAI) and intent scoring.
 * Calls provider REST APIs directly; keys come from the deployment environment (bring your own key).
 */
export {
  createGenerationClientFromEnv,
  createIntentScorerFromEnv,
  DEFAULT_AI_MODELS,
  describeAIConfiguration,
  type AIConfiguration,
  type AIEnvironment,
} from "./config";
export { AI_PROVIDER_NAMES, AIError, isAIError, type AIErrorKind } from "./errors";
export type { StructuredGenerationClient } from "./providers/client";
export { createGeminiClient, geminiThinkingConfig } from "./providers/gemini";
export { createOpenAIClient } from "./providers/openai";
export { createIntentScorer, type IntentScorer } from "./scoring/intent-scorer";
export {
  buildScoringPrompt,
  MAX_POST_CHARS_IN_PROMPT,
  SCORING_SYSTEM_PROMPT,
  type ProductContext,
} from "./scoring/prompt";
export { ASSESSMENTS_JSON_SCHEMA, parseAssessments } from "./scoring/schema";
