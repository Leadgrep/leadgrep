import { AuthenticationError, AuthorizationError } from "@leadgrep/auth";
import { BusinessValidationError, isDomainError, type Logger } from "@leadgrep/core";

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
  if (error instanceof AuthenticationError) {
    return Response.json(body("unauthenticated", error.message), { status: 401 });
  }
  if (error instanceof AuthorizationError) {
    return Response.json(body(error.code, error.message), { status: error.status });
  }
  if (isDomainError(error)) {
    const fields =
      error instanceof BusinessValidationError && error.field
        ? { [error.field]: [error.message] }
        : undefined;
    return Response.json(body(error.code, error.message, fields), { status: error.status });
  }
  logger.error({ err: error }, "Unhandled API error");
  return Response.json(body("internal_error", "Something went wrong. Please try again."), {
    status: 500,
  });
}
