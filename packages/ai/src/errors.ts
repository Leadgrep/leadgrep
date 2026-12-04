import type { AIProviderId } from "@leadgrep/types";

export type AIErrorKind =
  | "authentication"
  | "rate_limited"
  | "unavailable"
  | "invalid_request"
  | "invalid_response"
  | "not_configured";

/**
 * Errors from AI providers. Messages are safe to show users: they never include API keys, prompts
 * or post content. `retryable` tells the queue whether another attempt can succeed.
 */
export class AIError extends Error {
  override readonly name = "AIError";
  readonly kind: AIErrorKind;
  readonly provider: AIProviderId;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly status?: number;

  constructor(init: {
    kind: AIErrorKind;
    provider: AIProviderId;
    message: string;
    retryable: boolean;
    retryAfterMs?: number;
    status?: number;
    cause?: unknown;
  }) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.kind = init.kind;
    this.provider = init.provider;
    this.retryable = init.retryable;
    this.retryAfterMs = init.retryAfterMs;
    this.status = init.status;
  }
}

export function isAIError(error: unknown): error is AIError {
  return error instanceof AIError;
}

export const AI_PROVIDER_NAMES: Record<AIProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
};
