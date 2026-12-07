import type { ProviderId } from "../contracts/provider";
import { isProviderError, ProviderError, type ProviderErrorKind } from "../errors/provider-errors";
import { fetchJson } from "./fetch-json";

/** A JSON request to a third-party API, with auth, retries and errors already handled. */
export type ServiceHttp = (
  url: URL,
  init?: { method?: "GET" | "POST"; body?: unknown },
) => Promise<unknown>;

/** What an HTTP status means for one service, e.g. 402 = "out of credits". */
export type ExplainStatus = (
  status: number,
) => { kind: ProviderErrorKind; message: string } | undefined;

export interface ServiceHttpOptions {
  providerId: ProviderId;
  headers: Record<string, string>;
  /** Wait between retries (raised to the server's Retry-After when longer). */
  retryDelayMs: number;
  explainStatus: ExplainStatus;
  /** Attempts for answers worth retrying (429 rate limits and 5xx hiccups). Default 4. */
  maxAttempts?: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/**
 * `fetchJson` for a paid third-party API: sends its auth headers, retries 429 and 5xx a few times
 * (these services hiccup often and do not charge failed calls), and turns statuses the service
 * documents (bad key, no credits, bad query) into clear, non-retryable errors.
 */
export function createServiceHttp(options: ServiceHttpOptions): ServiceHttp {
  const sleep = options.sleep ?? defaultSleep;
  const maxAttempts = options.maxAttempts ?? 4;
  return async (url, init = {}) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetchJson(url, {
          providerId: options.providerId,
          method: init.method,
          body: init.body,
          headers: options.headers,
          fetch: options.fetch,
          timeoutMs: options.timeoutMs ?? 30_000,
          signal: options.signal,
        });
      } catch (error) {
        if (!isProviderError(error)) throw error;
        const retry =
          error.retryable &&
          (error.status === 429 || (error.status ?? 0) >= 500) &&
          attempt < maxAttempts;
        if (retry) {
          await sleep(Math.max(options.retryDelayMs, error.retryAfterMs ?? 0), options.signal);
          continue;
        }
        const explained = error.status ? options.explainStatus(error.status) : undefined;
        if (!explained) throw error;
        throw new ProviderError({
          kind: explained.kind,
          providerId: options.providerId,
          message: explained.message,
          retryable: false,
          status: error.status,
        });
      }
    }
  };
}
