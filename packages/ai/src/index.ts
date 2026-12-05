/**
 * @leadgrep/ai — AI provider adapters (Gemini, OpenAI), intent scoring and reply drafting.
 * Calls provider REST APIs directly; keys come from the deployment environment (bring your own key).
 */
export {
  createAIServiceFactory,
  createGenerationClientFromEnv,
  createIntentScorerFromEnv,
  createReplyGeneratorFromEnv,
  createServerAIServices,
  DEFAULT_AI_MODELS,
  describeAIConfiguration,
  type AIConfiguration,
  type AIKeySettings,
  type AIServiceFactory,
  type AIServiceFactoryOptions,
  type AIEnvironment,
} from "./config";
export { AI_PROVIDER_NAMES, AIError, isAIError, type AIErrorKind } from "./errors";
export type { StructuredGenerationClient } from "./providers/client";
export { createGeminiClient, geminiThinkingConfig } from "./providers/gemini";
export { createOpenAIClient } from "./providers/openai";
export {
  buildReplyPrompt,
  MAX_POST_CHARS_IN_REPLY_PROMPT,
  REPLY_SYSTEM_PROMPT,
  type ReplyLead,
} from "./replies/prompt";
export {
  createReplyGenerator,
  MAX_REPLY_CHARS,
  parseReply,
  REPLY_JSON_SCHEMA,
  type GeneratedReply,
  type ReplyGenerator,
} from "./replies/reply-generator";
export { createIntentScorer, type IntentScorer } from "./scoring/intent-scorer";
export {
  buildScoringPrompt,
  MAX_POST_CHARS_IN_PROMPT,
  SCORING_SYSTEM_PROMPT,
  type ProductContext,
} from "./scoring/prompt";
export { ASSESSMENTS_JSON_SCHEMA, parseAssessments } from "./scoring/schema";
