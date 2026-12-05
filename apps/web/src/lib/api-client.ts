/** Browser-side client for the LeadGrep REST API (`/api/v1`). Cookies carry the session. */

export type FieldErrors = Record<string, string[]>;

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: FieldErrors = {},
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: options.body === undefined ? undefined : { "content-type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiRequestError(
      0,
      "network_error",
      "Could not reach the server. Check your connection.",
    );
  }
  if (response.status === 204) return undefined as T;

  const payload = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { code: string; message: string; fields?: FieldErrors };
  } | null;
  if (!response.ok) {
    const error = payload?.error;
    throw new ApiRequestError(
      response.status,
      error?.code ?? "unknown_error",
      error?.message ?? `Request failed (${response.status})`,
      error?.fields,
    );
  }
  return payload?.data as T;
}
