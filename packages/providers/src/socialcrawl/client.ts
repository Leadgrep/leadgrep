import type { ProviderId } from "../contracts/provider";
import { ProviderError, type ProviderErrorKind } from "../errors/provider-errors";
import { createServiceHttp, type ServiceHttp } from "../http/service-http";

/**
 * SocialCrawl (https://www.socialcrawl.dev): one key that searches many platforms. Endpoints and
 * statuses from its docs (`/llms.txt` and the per-platform `/llms-<platform>.txt`): every call is
 * `GET /v1/<platform>/...` with the key in `x-api-key`; `GET /v1/credits/balance` is free; failed
 * (5xx) calls are refunded and 402 means the balance is too low.
 */
export const SOCIALCRAWL_API_BASE = "https://www.socialcrawl.dev/v1";
export const SOCIALCRAWL_ACCOUNT_ID = "socialcrawl";
export const SOCIALCRAWL_NAME = "SocialCrawl";
export const SOCIALCRAWL_HOMEPAGE = "https://www.socialcrawl.dev";
/** The setup step every provider that uses the shared SocialCrawl key shows. */
export const SOCIALCRAWL_KEY_STEP =
  "Uses your SocialCrawl key: saved once under SocialCrawl above, or SOCIALCRAWL_API_TOKEN on the server.";
/** SocialCrawl asks clients to wait a little before retrying 429 and 5xx answers. */
export const SOCIALCRAWL_RETRY_DELAY_MS = 2_000;

export function socialCrawlHeaders(apiKey: string): Record<string, string> {
  return { "x-api-key": apiKey };
}

/** SocialCrawl's documented statuses as clear, non-retryable errors. */
export function explainSocialCrawlStatus(
  status: number,
): { kind: ProviderErrorKind; message: string } | undefined {
  if (status === 401 || status === 403) {
    return { kind: "authentication", message: "SocialCrawl rejected the API key." };
  }
  if (status === 402) {
    return {
      kind: "invalid_request",
      message: "The SocialCrawl balance is too low. Add credits at socialcrawl.dev.",
    };
  }
  if (status === 400 || status === 422) {
    return {
      kind: "invalid_request",
      message: "SocialCrawl rejected the search. Try simpler keywords.",
    };
  }
  return undefined;
}

export interface SocialCrawlHttpOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
}

/** HTTP for one key: auth header, retries of 429/5xx and SocialCrawl's error messages. */
export function socialCrawlHttp(
  providerId: ProviderId,
  apiKey: string,
  options: SocialCrawlHttpOptions = {},
): ServiceHttp {
  return createServiceHttp({
    providerId,
    headers: socialCrawlHeaders(apiKey),
    retryDelayMs: SOCIALCRAWL_RETRY_DELAY_MS,
    explainStatus: explainSocialCrawlStatus,
    // Quora and other slow sources take a while; SocialCrawl times out upstream at about a minute.
    timeoutMs: options.timeoutMs ?? 90_000,
    fetch: options.fetch,
    sleep: options.sleep,
    signal: options.signal,
  });
}

/** The free balance call: fails with 401 for a bad key. */
export async function checkSocialCrawlKey(http: ServiceHttp): Promise<void> {
  await http(new URL(`${SOCIALCRAWL_API_BASE}/credits/balance`));
}

/** Not retried: a format change does not fix itself, and every retry pays for pages again. */
export function unexpectedSocialCrawlResponse(providerId: ProviderId): ProviderError {
  return new ProviderError({
    kind: "unavailable",
    providerId,
    message: "SocialCrawl returned an unexpected response",
    retryable: false,
  });
}
