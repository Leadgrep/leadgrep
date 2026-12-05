import type { AIProviderId } from "@leadgrep/types";
import { createGeminiClient } from "./providers/gemini";
import { createOpenAIClient } from "./providers/openai";
import type { StructuredGenerationClient } from "./providers/client";
import { createReplyGenerator, type ReplyGenerator } from "./replies/reply-generator";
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

/** Reply drafting for the configured provider, or `undefined` when no API key is set. */
export function createReplyGeneratorFromEnv(
  env: AIEnvironment,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): ReplyGenerator | undefined {
  const client = createGenerationClientFromEnv(env, options);
  return client ? createReplyGenerator(client) : undefined;
}

export interface AIServiceFactoryOptions {
  fetch?: typeof fetch;
  /** Timeout for scoring and reply requests. Default: the client's (60 s). */
  timeoutMs?: number;
  /** Timeout for the key check when a key is saved. Default 20 s. */
  verifyTimeoutMs?: number;
}

/** Settings for one AI account. Structurally compatible with `AISettings` in @leadgrep/core. */
export interface AIKeySettings {
  provider: AIProviderId;
  apiKey: string;
  /** Null: the provider's default model. */
  model: string | null;
}

const KEY_CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ok"],
  properties: { ok: { type: "boolean" } },
} as const;

/**
 * Builds scoring and reply services for any key (a workspace's own or the server's). Structurally
 * compatible with `AIServiceFactory` in @leadgrep/core.
 */
export function createAIServiceFactory(options: AIServiceFactoryOptions = {}) {
  function client(settings: AIKeySettings, timeoutMs: number | undefined) {
    const config = {
      apiKey: settings.apiKey,
      model: settings.model ?? DEFAULT_AI_MODELS[settings.provider],
      timeoutMs,
      fetch: options.fetch,
    };
    return settings.provider === "gemini" ? createGeminiClient(config) : createOpenAIClient(config);
  }

  return {
    create(settings: AIKeySettings) {
      const generation = client(settings, options.timeoutMs);
      return {
        provider: generation.provider,
        model: generation.model,
        scorer: createIntentScorer(generation),
        replies: createReplyGenerator(generation),
      };
    },

    /**
     * Checks a key and model with the smallest structured request (a few dozen tokens). Throws an
     * `AIError` when the provider rejects the key, does not know the model or cannot be reached.
     */
    async verify(settings: AIKeySettings): Promise<void> {
      await client(settings, options.verifyTimeoutMs ?? 20_000).generateJson({
        system: "You are a connectivity check. Answer with the requested JSON only.",
        user: 'Return {"ok": true}.',
        schema: KEY_CHECK_SCHEMA,
        schemaName: "key_check",
      });
    },

    defaultModel(provider: AIProviderId): string {
      return DEFAULT_AI_MODELS[provider];
    },
  };
}

export type AIServiceFactory = ReturnType<typeof createAIServiceFactory>;

/** AI services for the deployment-wide key in the environment, or `undefined` without one. */
export function createServerAIServices<T>(
  env: AIEnvironment,
  factory: { create(settings: AIKeySettings): T },
): (T & { source: "server" }) | undefined {
  const apiKey = apiKeyFor(env);
  if (!apiKey) return undefined;
  return {
    ...factory.create({ provider: env.AI_PROVIDER, apiKey, model: env.AI_MODEL || null }),
    source: "server" as const,
  };
}
