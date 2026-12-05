/**
 * Marks instances with a registry symbol. A bundler can load this package more than once (Next.js
 * keeps separate module graphs for pages and route handlers that share one server container), and
 * `instanceof` fails across those copies; `Symbol.for` is shared by all of them.
 */
const AUTHENTICATION_ERROR = Symbol.for("leadgrep.auth.AuthenticationError");
const AUTHORIZATION_ERROR = Symbol.for("leadgrep.auth.AuthorizationError");

function hasBrand(error: unknown, brand: symbol): boolean {
  return error instanceof Error && (error as unknown as Record<symbol, unknown>)[brand] === true;
}

/** No valid session (HTTP 401). */
export class AuthenticationError extends Error {
  readonly status = 401;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
    Object.defineProperty(this, AUTHENTICATION_ERROR, { value: true });
  }
}

export function isAuthenticationError(error: unknown): error is AuthenticationError {
  return error instanceof AuthenticationError || hasBrand(error, AUTHENTICATION_ERROR);
}

/**
 * The user may not access the workspace (HTTP 404) or lacks a permission in it (HTTP 403).
 * Non-members get `workspace_not_found` so workspace ids cannot be probed.
 */
export class AuthorizationError extends Error {
  readonly status: 403 | 404;
  readonly code: "workspace_not_found" | "forbidden";

  constructor(code: "workspace_not_found" | "forbidden", message?: string) {
    super(
      message ??
        (code === "forbidden" ? "You do not have permission to do this" : "Workspace not found"),
    );
    this.name = "AuthorizationError";
    this.code = code;
    this.status = code === "forbidden" ? 403 : 404;
    Object.defineProperty(this, AUTHORIZATION_ERROR, { value: true });
  }
}

export function isAuthorizationError(error: unknown): error is AuthorizationError {
  return error instanceof AuthorizationError || hasBrand(error, AUTHORIZATION_ERROR);
}
