import type { AIProviderId } from "@leadgrep/types";
import { createGeminiClient } from "./providers/gemini";
import { createOpenAIClient } from "./providers/openai";
import type { StructuredGenerationClient } from "./providers/client";
import { createIntentScorer, type IntentScorer } from "./scoring/intent-scorer";

/**
 * Default models when `AI_MODEL` is unset. `gemini-flash-latest` is Google's alias for the newest
 * Flash model (verified 2026-12-04: resolves to `gemini-3.8-flash`); pin a specific model with
 * `AI_MODEL` for reproducible scoring. `gpt-5.4-mini` has not been verified against the live API.
 */
export const DEFAULT_AI_MODELS: Record<AIProviderId, string> = {
  gemini: "gemini-flash-latest",
  openai: "gpt-5.4-mini",
};

export interface AIEnvironment {
  AI_PROVIDER: AIProviderId;
  AI_MODEL?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

export type AIConfiguration =
  | { configured: true; provider: AIProviderId; model: string }
  | { configured: false; provider: AIProviderId; reason: string };

function apiKeyFor(env: AIEnvironment): string | undefined {
  return env.AI_PROVIDER === "gemini" ? env.GEMINI_API_KEY : env.OPENAI_API_KEY;
}

/** Describes the AI setup without exposing keys (for startup logs and health output). */
export function describeAIConfiguration(env: AIEnvironment): AIConfiguration {
  if (!apiKeyFor(env)) {
    const variable = env.AI_PROVIDER === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
    return { configured: false, provider: env.AI_PROVIDER, reason: `${variable} is not set` };
  }
  return {
    configured: true,
    provider: env.AI_PROVIDER,
    model: env.AI_MODEL ?? DEFAULT_AI_MODELS[env.AI_PROVIDER],
  };
}

export function createGenerationClientFromEnv(
  env: AIEnvironment,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): StructuredGenerationClient | undefined {
  const apiKey = apiKeyFor(env);
  if (!apiKey) return undefined;
  const model = env.AI_MODEL ?? DEFAULT_AI_MODELS[env.AI_PROVIDER];
  return env.AI_PROVIDER === "gemini"
    ? createGeminiClient({ apiKey, model, ...options })
    : createOpenAIClient({ apiKey, model, ...options });
}

/** Intent scorer for the configured provider, or `undefined` when no API key is set. */
export function createIntentScorerFromEnv(
  env: AIEnvironment,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): IntentScorer | undefined {
  const client = createGenerationClientFromEnv(env, options);
  return client ? createIntentScorer(client) : undefined;
}
