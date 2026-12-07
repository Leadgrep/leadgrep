import { z } from "zod";
import { providerErrors } from "../../errors/provider-errors";
import type { RedditPost, RedditSearchService } from "./service";

const API_BASE = "https://api.redditapis.com";
const PROVIDER_ID = "reddit";

const count = z.number().finite().nonnegative().nullish().catch(undefined);

const postSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  title: z.string().nullish(),
  text: z.string().nullish(),
  author: z.string().nullish(),
  subreddit: z.string().nullish(),
  permalink: z.string().nullish(),
  created_utc: z.number().finite().nullish(),
  created: z.string().nullish(),
  upvotes: z.number().finite().nullish().catch(undefined),
  comments: count,
  upvote_ratio: count,
  link_flair_text: z.string().nullish(),
  is_self: z.boolean().nullish(),
  link_url: z.string().nullish(),
  over_18: z.boolean().nullish(),
  stickied: z.boolean().nullish(),
});

const pageSchema = z.object({
  posts: z.array(z.unknown()),
  after: z.string().nullish(),
});

function toDate(post: z.infer<typeof postSchema>): Date | undefined {
  const date =
    post.created_utc != null
      ? new Date(post.created_utc * 1000)
      : post.created
        ? new Date(post.created)
        : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

export function mapRedditApisPost(raw: unknown): RedditPost | null {
  const parsed = postSchema.safeParse(raw);
  if (!parsed.success) return null;
  const post = parsed.data;
  return {
    id: post.id,
    title: post.title ?? "",
    text: post.text ?? undefined,
    author: post.author ?? undefined,
    subreddit: post.subreddit ?? undefined,
    permalink: post.permalink ?? undefined,
    createdAt: toDate(post),
    score: post.upvotes ?? undefined,
    comments: post.comments ?? undefined,
    upvoteRatio: post.upvote_ratio ?? undefined,
    flair: post.link_flair_text ?? undefined,
    isSelf: post.is_self ?? undefined,
    linkUrl: post.link_url ?? undefined,
    over18: post.over_18 ?? undefined,
    stickied: post.stickied ?? undefined,
  };
}

/**
 * redditapis.com. Endpoints from its OpenAPI spec (https://docs.redditapis.com/openapi.json):
 * `GET /api/reddit/search` (`q`, `sort`, `t`, `limit` ≤ 100, `after`, `include_bodies`) and the free
 * `GET /account/me` for the key check, with `Authorization: Bearer <key>`. A search call costs
 * $0.0015 (or one read of a plan). `sort=new` is served as best matches within the time window, so
 * the provider reads the window and filters by date itself. Failed calls (429, 402, 5xx) are free.
 */
export const redditApisService: RedditSearchService = {
  id: "redditapis",
  name: "redditapis.com",
  homepageUrl: "https://www.redditapis.com",
  docsUrl: "https://docs.redditapis.com",
  setup:
    "redditapis.com: key from the dashboard at redditapis.com; $0.0015 per search call (one call per keyword and page).",
  authHeaders: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  retryDelayMs: 2_000,

  explainStatus(status) {
    if (status === 401 || status === 403) {
      return { kind: "authentication", message: "redditapis.com rejected the API key." };
    }
    if (status === 402) {
      return {
        kind: "invalid_request",
        message: "The redditapis.com balance is too low. Add credits in its dashboard.",
      };
    }
    if (status === 400) {
      return {
        kind: "invalid_request",
        message: "redditapis.com rejected the search. Try simpler keywords.",
      };
    }
    return undefined;
  },

  async searchPage(query, window, cursor, http) {
    const url = new URL(`${API_BASE}/api/reddit/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("sort", "new");
    url.searchParams.set("t", window);
    url.searchParams.set("limit", "100");
    // Fills in text-post bodies the list page leaves out, at no extra cost.
    url.searchParams.set("include_bodies", "true");
    if (cursor) url.searchParams.set("after", cursor);
    const page = pageSchema.safeParse(await http(url));
    if (!page.success) {
      throw providerErrors.unavailable(
        PROVIDER_ID,
        "redditapis.com returned an unexpected response",
      );
    }
    return {
      posts: page.data.posts.flatMap((raw) => mapRedditApisPost(raw) ?? []),
      nextCursor: page.data.after || undefined,
    };
  },

  async checkKey(http) {
    await http(new URL(`${API_BASE}/account/me`));
  },
};
