/** No valid session (HTTP 401). */
export class AuthenticationError extends Error {
  readonly status = 401;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
  }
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
  }
}
