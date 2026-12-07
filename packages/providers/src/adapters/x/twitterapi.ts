import { z } from "zod";
import { providerErrors } from "../../errors/provider-errors";
import type { XSearchService } from "./service";
import { parseXDate, toCount, X_PROVIDER_ID, type XTweet } from "./shared";

const API_BASE = "https://api.twitterapi.io";

const tweetSchema = z.object({
  id: z.string().regex(/^\d+$/),
  text: z.string().nullish(),
  createdAt: z.string().nullish(),
  lang: z.string().nullish(),
  likeCount: z.unknown().optional(),
  retweetCount: z.unknown().optional(),
  replyCount: z.unknown().optional(),
  viewCount: z.unknown().optional(),
  isReply: z.boolean().nullish(),
  isRetweet: z.boolean().nullish(),
  isQuote: z.boolean().nullish(),
  inReplyToUsername: z.string().nullish(),
  conversationId: z.string().nullish(),
  author: z
    .object({
      userName: z.string().nullish(),
      name: z.string().nullish(),
      followers: z.unknown().optional(),
    })
    .nullish(),
  entities: z
    .object({
      urls: z
        .array(z.object({ url: z.string().nullish(), expanded_url: z.string().nullish() }))
        .nullish(),
    })
    .nullish(),
  quoted_tweet: z.object({ text: z.string().nullish() }).nullish(),
  retweeted_tweet: z.unknown().nullish(),
});

const pageSchema = z.object({
  tweets: z.array(z.unknown()),
  has_next_page: z.boolean().nullish(),
  next_cursor: z.string().nullish(),
});

export function mapTwitterApiTweet(raw: unknown): XTweet | null {
  const parsed = tweetSchema.safeParse(raw);
  if (!parsed.success) return null;
  const tweet = parsed.data;
  return {
    id: tweet.id,
    text: tweet.text ?? "",
    createdAt: parseXDate(tweet.createdAt),
    lang: tweet.lang ?? undefined,
    likes: toCount(tweet.likeCount),
    reposts: toCount(tweet.retweetCount),
    replies: toCount(tweet.replyCount),
    views: toCount(tweet.viewCount),
    isReply: tweet.isReply ?? undefined,
    isQuote: tweet.isQuote ?? undefined,
    isRetweet: Boolean(tweet.isRetweet || tweet.retweeted_tweet),
    inReplyToUsername: tweet.inReplyToUsername ?? undefined,
    conversationId: tweet.conversationId ?? undefined,
    author: tweet.author
      ? {
          userName: tweet.author.userName ?? undefined,
          name: tweet.author.name ?? undefined,
          followers: toCount(tweet.author.followers),
        }
      : undefined,
    links: (tweet.entities?.urls ?? []).flatMap((link) =>
      link.expanded_url ? [{ short: link.url ?? undefined, expanded: link.expanded_url }] : [],
    ),
    quotedText: tweet.quoted_tweet?.text ?? undefined,
  };
}

/**
 * twitterapi.io. Endpoints from https://docs.twitterapi.io: `GET /twitter/tweet/advanced_search`
 * (`query`, `queryType`, `cursor`) and `GET /oapi/my/info` for the key check; `x-api-key` header.
 * It answers 503 now and then ("retry in a few seconds, you were not charged"), and accounts that
 * never topped up may send one request every 5 seconds.
 */
export const twitterApiService: XSearchService = {
  id: "twitterapi",
  name: "twitterapi.io",
  homepageUrl: "https://twitterapi.io",
  docsUrl: "https://docs.twitterapi.io",
  setup: "twitterapi.io: key from the dashboard at twitterapi.io; about $0.15 per 1,000 tweets.",
  authHeaders: (apiKey) => ({ "x-api-key": apiKey }),
  retryDelayMs: 5_500,

  explainStatus(status) {
    if (status === 401 || status === 403) {
      return { kind: "authentication", message: "twitterapi.io rejected the API key." };
    }
    if (status === 402) {
      return {
        kind: "invalid_request",
        message: "The twitterapi.io account is out of credits. Top it up in its dashboard.",
      };
    }
    if (status === 400) {
      return {
        kind: "invalid_request",
        message: "twitterapi.io rejected the search query. Try simpler keywords.",
      };
    }
    return undefined;
  },

  async searchPage(query, cursor, http) {
    const url = new URL(`${API_BASE}/twitter/tweet/advanced_search`);
    url.searchParams.set("query", query);
    url.searchParams.set("queryType", "Latest");
    url.searchParams.set("cursor", cursor ?? "");
    const page = pageSchema.safeParse(await http(url));
    if (!page.success) {
      throw providerErrors.unavailable(
        X_PROVIDER_ID,
        "twitterapi.io returned an unexpected response",
      );
    }
    return {
      tweets: page.data.tweets.flatMap((raw) => mapTwitterApiTweet(raw) ?? []),
      nextCursor:
        page.data.has_next_page && page.data.next_cursor ? page.data.next_cursor : undefined,
    };
  },

  async checkKey(http) {
    await http(new URL(`${API_BASE}/oapi/my/info`));
  },
};
