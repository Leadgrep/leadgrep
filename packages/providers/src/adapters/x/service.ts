import type { ProviderErrorKind } from "../../errors/provider-errors";
import type { XTweet } from "./shared";

/** The third-party services LeadGrep can search X through. */
export const X_SERVICE_IDS = ["twitterapi", "socialdata", "twexapi"] as const;
export type XServiceId = (typeof X_SERVICE_IDS)[number];

export function isXServiceId(value: unknown): value is XServiceId {
  return typeof value === "string" && (X_SERVICE_IDS as readonly string[]).includes(value);
}

/** Makes one HTTP request for a service: JSON in and out, retries and error mapping included. */
export type XHttp = (
  url: URL,
  init?: { method?: "GET" | "POST"; body?: unknown },
) => Promise<unknown>;

export interface XSearchPage {
  tweets: XTweet[];
  /** Cursor for the next page; absent when the service reports no more results. */
  nextCursor?: string;
}

/**
 * One way of searching X. Adding a service means implementing this interface (with endpoints from
 * the service's documentation) and listing it in `X_SEARCH_SERVICES`.
 */
export interface XSearchService {
  id: XServiceId;
  /** Shown in the UI and recorded on each lead ("via SocialData"). */
  name: string;
  homepageUrl: string;
  docsUrl: string;
  /** Where users get a key and what it costs, shown on the provider settings page. */
  setup: string;
  /** How the key is sent. */
  authHeaders(apiKey: string): Record<string, string>;
  /** Waits between retries of 429 and 5xx answers (the service's rate limits). */
  retryDelayMs: number;
  /** Explains a service-specific HTTP status, e.g. "out of credits"; `undefined` keeps the default. */
  explainStatus(status: number): { kind: ProviderErrorKind; message: string } | undefined;
  /** One page of search results (newest first) for a query in X's search syntax. */
  searchPage(query: string, cursor: string | undefined, http: XHttp): Promise<XSearchPage>;
  /** Resolves when the key works, with as little cost as the service allows. */
  checkKey(http: XHttp): Promise<void>;
}
