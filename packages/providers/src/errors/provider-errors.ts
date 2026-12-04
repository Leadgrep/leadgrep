export type ProviderErrorKind =
  | "authentication"
  | "rate_limited"
  | "unavailable"
  | "invalid_request"
  | "not_configured"
  | "not_found";

/**
 * Base error for provider failures. `retryable` tells the worker whether a retry with backoff
 * can help; messages are safe to show to users and must never contain credentials.
 */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly providerId: string;
  readonly retryable: boolean;
  /** Suggested wait before retrying, when the provider told us (e.g. Retry-After). */
  readonly retryAfterMs?: number;
  /** Upstream HTTP status, if any. */
  readonly status?: number;

  constructor(params: {
    kind: ProviderErrorKind;
    providerId: string;
    message: string;
    retryable: boolean;
    retryAfterMs?: number;
    status?: number;
    cause?: unknown;
  }) {
    super(params.message, { cause: params.cause });
    this.name = "ProviderError";
    this.kind = params.kind;
    this.providerId = params.providerId;
    this.retryable = params.retryable;
    this.retryAfterMs = params.retryAfterMs;
    this.status = params.status;
  }
}

export const providerErrors = {
  authentication: (
    providerId: string,
    message = "The provider rejected the credentials",
    status?: number,
  ) => new ProviderError({ kind: "authentication", providerId, message, retryable: false, status }),

  rateLimited: (providerId: string, retryAfterMs?: number, status = 429) =>
    new ProviderError({
      kind: "rate_limited",
      providerId,
      message: "The provider rate limit was reached",
      retryable: true,
      retryAfterMs,
      status,
    }),

  unavailable: (
    providerId: string,
    message = "The provider is temporarily unavailable",
    status?: number,
    cause?: unknown,
  ) =>
    new ProviderError({ kind: "unavailable", providerId, message, retryable: true, status, cause }),

  invalidRequest: (providerId: string, message: string, status?: number) =>
    new ProviderError({ kind: "invalid_request", providerId, message, retryable: false, status }),

  notConfigured: (
    providerId: string,
    message = "The provider is not configured for this workspace",
  ) => new ProviderError({ kind: "not_configured", providerId, message, retryable: false }),

  notFound: (providerId: string) =>
    new ProviderError({
      kind: "not_found",
      providerId,
      message: `Unknown provider "${providerId}"`,
      retryable: false,
    }),
};

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}

/** Network failures, timeouts and provider-side errors are retryable; bad requests/credentials are not. */
export function isRetryableProviderError(error: unknown): boolean {
  if (isProviderError(error)) return error.retryable;
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}
