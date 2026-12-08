import {
  checkSocialCrawlKey,
  explainSocialCrawlStatus,
  SOCIALCRAWL_API_BASE,
  SOCIALCRAWL_HOMEPAGE,
  SOCIALCRAWL_RETRY_DELAY_MS,
  socialCrawlHeaders,
  unexpectedSocialCrawlResponse,
} from "../../socialcrawl/client";
import { extString, mapUnifiedPost, parseUnifiedPage } from "../../socialcrawl/unified";
import type { LinkedInPost, LinkedInSearchService } from "./service";

const PROVIDER_ID = "linkedin";
const ACTIVITY_ID = /^\d{6,25}$/;

/** Maps one SocialCrawl search row; `null` for malformed or deleted posts. */
export function mapSocialCrawlItem(raw: unknown): LinkedInPost | null {
  const post = mapUnifiedPost(raw, ACTIVITY_ID);
  if (!post) return null;
  const nonNegative = (value: number | undefined) =>
    value != null && value >= 0 ? value : undefined;
  return {
    id: post.id,
    url: post.url,
    text: post.text,
    authorName: post.authorName,
    authorHandle: post.authorHandle,
    authorUrl: extString(post.ext, "author_url") ?? post.authorUrl,
    authorHeadline: extString(post.ext, "author_headline"),
    authorType: extString(post.ext, "author_type"),
    publishedAt: post.publishedAt,
    likes: nonNegative(post.likes),
    comments: post.comments,
    shares: post.shares,
  };
}

/** LinkedIn's own date filter: the narrowest one that still reaches back to `since`. */
export function datePostedFor(
  since: Date | undefined,
  now: Date,
): "past_24h" | "past_week" | "past_month" | undefined {
  if (!since) return "past_week";
  const hours = (now.getTime() - since.getTime()) / 3_600_000;
  if (hours <= 24) return "past_24h";
  if (hours <= 24 * 7) return "past_week";
  if (hours <= 24 * 30) return "past_month";
  return undefined;
}

/**
 * SocialCrawl (https://www.socialcrawl.dev). Endpoints from its docs (`/llms-linkedin.txt`) and
 * OpenAPI spec (`/openapi.json`): `GET /v1/linkedin/search/posts` (`query`, `sort_by`
 * `date_posted` or `relevance`, `date_posted`, `since`, `cursor`), 5 credits per page of about 10 posts, and the free
 * `GET /v1/credits/balance` for the key check, with the key in `x-api-key`. Pages left empty by
 * `since` are free; failed (5xx) calls are refunded. Its optional AI labels are turned off
 * (`judgments=off`): LeadGrep scores leads itself.
 */
export const socialCrawlService: LinkedInSearchService = {
  id: "socialcrawl",
  name: "SocialCrawl",
  homepageUrl: SOCIALCRAWL_HOMEPAGE,
  docsUrl: "https://www.socialcrawl.dev/docs/linkedin",
  setup:
    "SocialCrawl: key from socialcrawl.dev (100 free credits, no card); 5 credits per page of about 10 posts.",
  authHeaders: socialCrawlHeaders,
  retryDelayMs: SOCIALCRAWL_RETRY_DELAY_MS,
  explainStatus: explainSocialCrawlStatus,

  async searchPage({ query, since, now, order, cursor }, http) {
    const url = new URL(`${SOCIALCRAWL_API_BASE}/linkedin/search/posts`);
    url.searchParams.set("query", query);
    url.searchParams.set("sort_by", order === "relevance" ? "relevance" : "date_posted");
    const window = datePostedFor(since, now);
    if (window) url.searchParams.set("date_posted", window);
    if (since) url.searchParams.set("since", since.toISOString());
    url.searchParams.set("judgments", "off");
    if (cursor) url.searchParams.set("cursor", cursor);

    const page = parseUnifiedPage(await http(url));
    if (!page) throw unexpectedSocialCrawlResponse(PROVIDER_ID);
    return {
      posts: page.items.flatMap((raw) => mapSocialCrawlItem(raw) ?? []),
      nextCursor: page.nextCursor,
      pageSize: page.pageSize || undefined,
    };
  },

  checkKey: checkSocialCrawlKey,
};
