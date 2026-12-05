import { isAIError, type AIError } from "@leadgrep/ai";
import { isAuthenticationError, isAuthorizationError } from "@leadgrep/auth";
import { isDomainError, type Logger } from "@leadgrep/core";

export type FieldErrors = Record<string, string[]>;

/** An error with a status, code and message that are safe to show to API clients. */
export class ApiError extends Error {
  readonly fields?: FieldErrors;
  readonly headers?: Record<string, string>;

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    options: { fields?: FieldErrors; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.fields = options.fields;
    this.headers = options.headers;
  }
}

/** JSON body of every error response. */
export interface ApiErrorBody {
  error: { code: string; message: string; fields?: FieldErrors };
}

interface ZodLikeError {
  name: "ZodError";
  issues: { path: PropertyKey[]; message: string }[];
}

/** Duck-typed: the validation package may load its own copy of zod. */
function isZodError(error: unknown): error is ZodLikeError {
  return (
    error instanceof Error &&
    error.name === "ZodError" &&
    Array.isArray((error as Partial<ZodLikeError>).issues)
  );
}

function fieldErrorsFromZod(error: ZodLikeError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

function body(code: string, message: string, fields?: FieldErrors): ApiErrorBody {
  return { error: fields ? { code, message, fields } : { code, message } };
}

/**
 * Maps any thrown value to a JSON error response. Only errors designed to be user-facing pass
 * their message through; everything else is logged and answered with a generic 500.
 */
export function toErrorResponse(error: unknown, logger: Logger): Response {
  if (error instanceof ApiError) {
    return Response.json(body(error.code, error.message, error.fields), {
      status: error.status,
      headers: error.headers,
    });
  }
  if (isZodError(error)) {
    return Response.json(
      body("invalid_request", "Some fields are invalid", fieldErrorsFromZod(error)),
      {
        status: 400,
      },
    );
  }
  // Type guards, not `instanceof`: see the note on DomainError in @leadgrep/core.
  if (isAuthenticationError(error)) {
    return Response.json(body("unauthenticated", error.message), { status: 401 });
  }
  if (isAuthorizationError(error)) {
    return Response.json(body(error.code, error.message), { status: error.status });
  }
  if (isAIError(error)) return aiErrorResponse(error, logger);
  if (isDomainError(error)) {
    const field = error.code === "validation_failed" ? (error as { field?: unknown }).field : null;
    const fields = typeof field === "string" && field ? { [field]: [error.message] } : undefined;
    return Response.json(body(error.code, error.message, fields), { status: error.status });
  }
  logger.error({ err: error }, "Unhandled API error");
  return Response.json(body("internal_error", "Something went wrong. Please try again."), {
    status: 500,
  });
}

/** HTTP status per AI failure: the provider's own problems are a bad gateway (502). */
const AI_ERROR_STATUS: Record<AIError["kind"], number> = {
  rate_limited: 429,
  unavailable: 503,
  not_configured: 503,
  authentication: 502,
  invalid_request: 502,
  invalid_response: 502,
};

/** AI provider errors carry messages written to be shown (never keys, prompts or post text). */
function aiErrorResponse(error: AIError, logger: Logger): Response {
  logger.warn(
    { provider: error.provider, kind: error.kind, status: error.status },
    "AI request failed",
  );
  const retryAfter =
    error.retryAfterMs === undefined
      ? undefined
      : Math.max(1, Math.ceil(error.retryAfterMs / 1000));
  return Response.json(body(`ai_${error.kind}`, error.message), {
    status: AI_ERROR_STATUS[error.kind],
    headers: retryAfter === undefined ? undefined : { "retry-after": String(retryAfter) },
  });
}
