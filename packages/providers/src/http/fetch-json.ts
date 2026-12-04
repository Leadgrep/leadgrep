import { providerErrors } from "../errors/provider-errors";

export interface FetchJsonOptions {
  providerId: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  /** Per-request timeout. Default 15s. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Injectable for tests. */
  fetch?: typeof fetch;
}

/** Parses `Retry-After` (seconds or HTTP date) into milliseconds. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * Fetches JSON from a provider API and maps failures to `ProviderError`s:
 * 401/403 → authentication, 429 → rate_limited (with Retry-After), 5xx/network/timeout → unavailable,
 * other 4xx → invalid_request. Response bodies of errors are not included (they may echo secrets).
 */
export async function fetchJson<T = unknown>(
  url: string | URL,
  options: FetchJsonOptions,
): Promise<T> {
  const doFetch = options.fetch ?? fetch;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 15_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await doFetch(url, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const reason = timeout.aborted
      ? "Request to provider timed out"
      : "Could not reach the provider";
    throw providerErrors.unavailable(options.providerId, reason, undefined, error);
  }

  if (!response.ok) {
    const { status } = response;
    await response.body?.cancel().catch(() => undefined);
    if (status === 401 || status === 403)
      throw providerErrors.authentication(options.providerId, undefined, status);
    if (status === 429) {
      throw providerErrors.rateLimited(
        options.providerId,
        parseRetryAfter(response.headers.get("retry-after")),
      );
    }
    if (status >= 500) {
      throw providerErrors.unavailable(
        options.providerId,
        `Provider responded with HTTP ${status}`,
        status,
      );
    }
    throw providerErrors.invalidRequest(
      options.providerId,
      `Provider responded with HTTP ${status}`,
      status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch (error) {
    throw providerErrors.unavailable(
      options.providerId,
      "Provider returned invalid JSON",
      response.status,
      error,
    );
  }
}
