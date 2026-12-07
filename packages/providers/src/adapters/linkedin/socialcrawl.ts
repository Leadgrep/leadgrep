import { z } from "zod";
import { ProviderError } from "../../errors/provider-errors";
import type { LinkedInPost, LinkedInSearchService } from "./service";

const API_BASE = "https://www.socialcrawl.dev/v1";
const PROVIDER_ID = "linkedin";

const text = z.string().nullish().catch(undefined);
const count = z.number().finite().nonnegative().nullish().catch(undefined);

/** The fields LeadGrep reads from SocialCrawl's unified post shape; others are ignored. */
const itemSchema = z.object({
  post: z.object({
    id: z.string().regex(/^\d{6,25}$/),
    url: text,
    content: z.object({ text }).nullish().catch(undefined),
    author: z.object({ username: text, display_name: text, url: text }).nullish().catch(undefined),
    engagement: z
      .object({ likes: count, comments: count, shares: count })
      .nullish()
      .catch(undefined),
    flags: z.object({ deleted: z.boolean().nullish() }).nullish().catch(undefined),
    published_at: z.union([z.string(), z.number().finite()]).nullish().catch(undefined),
    ext: z
      .object({ author_url: text, author_headline: text, author_type: text })
      .nullish()
      .catch(undefined),
  }),
});

const pageSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(z.unknown()) }),
  // A page emptied by `since` is free and reports `page_size: 0`, `has_more: false`.
  pagination: z
    .object({
      next_cursor: z.string().nullish().catch(undefined),
      has_more: z.boolean().nullish().catch(undefined),
      page_size: z.number().int().nonnegative().nullish().catch(undefined),
    })
    .nullish()
    .catch(undefined),
});

function toDate(value: string | number | null | undefined): Date | undefined {
  if (value == null || value === "") return undefined;
  // Epoch numbers may be seconds or milliseconds.
  const date =
    typeof value === "number" ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Maps one SocialCrawl search row; `null` for malformed or deleted posts. */
export function mapSocialCrawlItem(raw: unknown): LinkedInPost | null {
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { post } = parsed.data;
  if (post.flags?.deleted) return null;
  return {
    id: post.id,
    url: post.url ?? undefined,
    text: post.content?.text ?? undefined,
    authorName: post.author?.display_name ?? undefined,
    authorHandle: post.author?.username ?? undefined,
    authorUrl: post.ext?.author_url ?? post.author?.url ?? undefined,
    authorHeadline: post.ext?.author_headline ?? undefined,
    authorType: post.ext?.author_type ?? undefined,
    publishedAt: toDate(post.published_at),
    likes: post.engagement?.likes ?? undefined,
    comments: post.engagement?.comments ?? undefined,
    shares: post.engagement?.shares ?? undefined,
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
  homepageUrl: "https://www.socialcrawl.dev",
  docsUrl: "https://www.socialcrawl.dev/docs/linkedin",
  setup:
    "SocialCrawl: key from socialcrawl.dev (100 free credits, no card); 5 credits per page of about 10 posts.",
  authHeaders: (apiKey) => ({ "x-api-key": apiKey }),
  retryDelayMs: 2_000,

  explainStatus(status) {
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
  },

  async searchPage({ query, since, now, order, cursor }, http) {
    const url = new URL(`${API_BASE}/linkedin/search/posts`);
    url.searchParams.set("query", query);
    url.searchParams.set("sort_by", order === "relevance" ? "relevance" : "date_posted");
    const window = datePostedFor(since, now);
    if (window) url.searchParams.set("date_posted", window);
    if (since) url.searchParams.set("since", since.toISOString());
    url.searchParams.set("judgments", "off");
    if (cursor) url.searchParams.set("cursor", cursor);

    const page = pageSchema.safeParse(await http(url));
    if (!page.success) {
      // Not retried: a format change does not fix itself, and every retry pays for pages again.
      throw new ProviderError({
        kind: "unavailable",
        providerId: PROVIDER_ID,
        message: "SocialCrawl returned an unexpected response",
        retryable: false,
      });
    }
    const { pagination } = page.data;
    return {
      posts: page.data.data.items.flatMap((raw) => mapSocialCrawlItem(raw) ?? []),
      nextCursor: (pagination?.has_more !== false && pagination?.next_cursor) || undefined,
      pageSize: pagination?.page_size || undefined,
    };
  },

  async checkKey(http) {
    await http(new URL(`${API_BASE}/credits/balance`));
  },
};
