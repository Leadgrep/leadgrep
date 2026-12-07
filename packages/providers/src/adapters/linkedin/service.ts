import type { ExplainStatus, ServiceHttp } from "../../http/service-http";

/**
 * LinkedIn has no public search API, so LeadGrep searches LinkedIn posts through a third-party
 * service. One is supported so far; more can be added the same way as X's and Reddit's.
 */
export const LINKEDIN_SERVICE_IDS = ["socialcrawl"] as const;
export type LinkedInServiceId = (typeof LINKEDIN_SERVICE_IDS)[number];

export function isLinkedInServiceId(value: unknown): value is LinkedInServiceId {
  return typeof value === "string" && (LINKEDIN_SERVICE_IDS as readonly string[]).includes(value);
}

/** A LinkedIn post in a service-neutral shape. */
export interface LinkedInPost {
  /** Numeric activity id, e.g. `7535817314307358722`. */
  id: string;
  url?: string;
  text?: string;
  authorName?: string;
  /** Public profile or company slug. */
  authorHandle?: string;
  authorUrl?: string;
  authorHeadline?: string;
  /** `person` or `company`, when the service says. */
  authorType?: string;
  publishedAt?: Date;
  likes?: number;
  comments?: number;
  shares?: number;
}

export interface LinkedInSearchPage {
  posts: LinkedInPost[];
  /** Cursor for the next page; absent when the service offers no more. */
  nextCursor?: string;
  /** Rows a full page holds; a shorter page means the date cut-off was reached. */
  pageSize?: number;
}

/** One third-party LinkedIn post search API. */
export interface LinkedInSearchService {
  id: LinkedInServiceId;
  /** Shown to users, e.g. "SocialCrawl". */
  name: string;
  homepageUrl: string;
  docsUrl: string;
  /** One setup line: where to get a key and what it costs. */
  setup: string;
  authHeaders(apiKey: string): Record<string, string>;
  /** Wait between retries of 429/5xx answers. */
  retryDelayMs: number;
  explainStatus: ExplainStatus;
  /** One page of posts matching `query`, newest first, published at or after `since`. */
  searchPage(
    query: string,
    since: Date | undefined,
    now: Date,
    cursor: string | undefined,
    http: ServiceHttp,
  ): Promise<LinkedInSearchPage>;
  /** A free request that fails with 401 for a bad key. */
  checkKey(http: ServiceHttp): Promise<void>;
}
