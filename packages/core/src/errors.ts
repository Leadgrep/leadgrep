export type DomainErrorCode = "not_found" | "conflict" | "invalid_state" | "validation_failed";

/** Base class for business-rule failures. `status` is the suggested HTTP status for API layers. */
export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;
  abstract readonly status: number;
}

export class NotFoundError extends DomainError {
  readonly code = "not_found" as const;
  readonly status = 404;
  constructor(readonly entity: string) {
    super(`${entity} not found`);
    this.name = "NotFoundError";
  }
}

/** A uniqueness or concurrency conflict (e.g. workspace slug already taken). */
export class ConflictError extends DomainError {
  readonly code = "conflict" as const;
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

/** The operation is not allowed in the entity's current state (e.g. running a paused monitor). */
export class InvalidStateError extends DomainError {
  readonly code = "invalid_state" as const;
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "InvalidStateError";
  }
}

/** Input passed schema validation but violates a business rule. */
export class BusinessValidationError extends DomainError {
  readonly code = "validation_failed" as const;
  readonly status = 422;
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "BusinessValidationError";
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
