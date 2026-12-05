import type { AIProviderId } from "@leadgrep/types";

export type AIErrorKind =
  | "authentication"
  | "rate_limited"
  | "unavailable"
  | "invalid_request"
  | "invalid_response"
  | "not_configured";

/**
 * Marks instances with a registry symbol. A bundler can load this package more than once (Next.js
 * keeps separate module graphs for pages and route handlers that share one server container), and
 * `instanceof` fails across those copies; `Symbol.for` is shared by all of them.
 */
const AI_ERROR = Symbol.for("leadgrep.ai.AIError");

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
    Object.defineProperty(this, AI_ERROR, { value: true });
  }
}

export function isAIError(error: unknown): error is AIError {
  return (
    error instanceof AIError ||
    (error instanceof Error && (error as unknown as Record<symbol, unknown>)[AI_ERROR] === true)
  );
}

export const AI_PROVIDER_NAMES: Record<AIProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
};
