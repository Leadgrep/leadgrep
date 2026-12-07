import type { ExplainStatus, ServiceHttp } from "../../http/service-http";

/**
 * Reddit's official API is not available to most new applications, so LeadGrep searches Reddit
 * through a third-party service. One is supported so far; more can be added the same way as X's.
 */
export const REDDIT_SERVICE_IDS = ["redditapis"] as const;
export type RedditServiceId = (typeof REDDIT_SERVICE_IDS)[number];

export function isRedditServiceId(value: unknown): value is RedditServiceId {
  return typeof value === "string" && (REDDIT_SERVICE_IDS as readonly string[]).includes(value);
}

/** Reddit's search time filter (`t`). */
export type RedditTimeWindow = "hour" | "day" | "week" | "month" | "year" | "all";

/** A Reddit post in a service-neutral shape. */
export interface RedditPost {
  /** Base-36 post id, e.g. `1y4jd6e` (without the `t3_` prefix). */
  id: string;
  title: string;
  /** Body of a text post (markdown), when the service returns it. */
  text?: string;
  author?: string;
  subreddit?: string;
  /** Path such as `/r/sub/comments/<id>/<slug>/`. */
  permalink?: string;
  createdAt?: Date;
  score?: number;
  comments?: number;
  upvoteRatio?: number;
  flair?: string;
  isSelf?: boolean;
  /** Where a link post points. */
  linkUrl?: string;
  over18?: boolean;
  stickied?: boolean;
}

export interface RedditSearchPage {
  posts: RedditPost[];
  /** Cursor for the next page; absent when the service offers no more. */
  nextCursor?: string;
}

/** One third-party Reddit search API. */
export interface RedditSearchService {
  id: RedditServiceId;
  /** Shown to users, e.g. "redditapis.com". */
  name: string;
  homepageUrl: string;
  docsUrl: string;
  /** One setup line: where to get a key and what it costs. */
  setup: string;
  authHeaders(apiKey: string): Record<string, string>;
  /** Wait between retries of 429/5xx answers. */
  retryDelayMs: number;
  explainStatus: ExplainStatus;
  /** One page of posts matching `query` within `window`. */
  searchPage(
    query: string,
    window: RedditTimeWindow,
    cursor: string | undefined,
    http: ServiceHttp,
  ): Promise<RedditSearchPage>;
  /** A cheap request that fails with 401/403 for a bad key. */
  checkKey(http: ServiceHttp): Promise<void>;
}
