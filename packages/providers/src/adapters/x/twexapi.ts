import { z } from "zod";
import { providerErrors } from "../../errors/provider-errors";
import type { XSearchService } from "./service";
import { parseXDate, toCount, X_PROVIDER_ID, type XTweet } from "./shared";

const API_BASE = "https://api.twexapi.io";

const tweetSchema = z.object({
  tweet_id: z.string().regex(/^\d+$/),
  full_text: z.string().nullish(),
  text: z.string().nullish(),
  created_at_datetime: z.string().nullish(),
  created_at: z.string().nullish(),
  lang: z.string().nullish(),
  favorite_count: z.unknown().optional(),
  retweet_count: z.unknown().optional(),
  reply_count: z.unknown().optional(),
  view_count: z.unknown().optional(),
  in_reply_to: z.string().nullish(),
  in_reply_to_screen_name: z.string().nullish(),
  is_quote_status: z.boolean().nullish(),
  quote: z.object({ full_text: z.string().nullish(), text: z.string().nullish() }).nullish(),
  retweeted_tweet: z.unknown().nullish(),
  urls: z.array(z.string()).nullish(),
  user: z
    .object({
      screen_name: z.string().nullish(),
      name: z.string().nullish(),
      followers_count: z.unknown().optional(),
    })
    .nullish(),
});

const pageSchema = z.object({
  code: z.number().nullish(),
  data: z.array(z.unknown()).nullish(),
  has_next_page: z.boolean().nullish(),
  next_cursor: z.string().nullish(),
});

export function mapTwexTweet(raw: unknown): XTweet | null {
  const parsed = tweetSchema.safeParse(raw);
  if (!parsed.success) return null;
  const tweet = parsed.data;
  return {
    id: tweet.tweet_id,
    text: tweet.full_text ?? tweet.text ?? "",
    createdAt: parseXDate(tweet.created_at_datetime) ?? parseXDate(tweet.created_at),
    lang: tweet.lang ?? undefined,
    likes: toCount(tweet.favorite_count),
    reposts: toCount(tweet.retweet_count),
    replies: toCount(tweet.reply_count),
    views: toCount(tweet.view_count),
    isReply: Boolean(tweet.in_reply_to),
    isQuote: tweet.is_quote_status ?? undefined,
    isRetweet: Boolean(tweet.retweeted_tweet),
    inReplyToUsername: tweet.in_reply_to_screen_name ?? undefined,
    author: tweet.user
      ? {
          userName: tweet.user.screen_name ?? undefined,
          name: tweet.user.name ?? undefined,
          followers: toCount(tweet.user.followers_count),
        }
      : undefined,
    // Expanded URLs only: the t.co links in the text cannot be matched to them reliably.
    links: (tweet.urls ?? []).map((expanded) => ({ expanded })),
    quotedText: tweet.quote?.full_text ?? tweet.quote?.text ?? undefined,
  };
}

/**
 * TwexAPI. Endpoints from its OpenAPI spec (https://docs.twexapi.io/openapi.json):
 * `POST /twitter/advanced_search/page` (`searchTerms`, `sortBy`, `next_cursor`) and `GET /balance`
 * for the key check, with `Authorization: Bearer <key>`. Responses use a `{ code, msg, data }`
 * envelope; `has_next_page` can stay true after the last result, so an empty page also ends paging.
 */
export const twexApiService: XSearchService = {
  id: "twexapi",
  name: "TwexAPI",
  homepageUrl: "https://twexapi.io",
  docsUrl: "https://docs.twexapi.io",
  setup:
    "TwexAPI: key from the dashboard at twexapi.io; about $0.20 per 1,000 results, failed requests are free.",
  authHeaders: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  retryDelayMs: 3_000,

  explainStatus(status) {
    if (status === 401) {
      return { kind: "authentication", message: "TwexAPI rejected the API key." };
    }
    if (status === 403) {
      return {
        kind: "invalid_request",
        message: "TwexAPI refused the request: the account may be out of credits or restricted.",
      };
    }
    if (status === 400 || status === 422) {
      return {
        kind: "invalid_request",
        message: "TwexAPI rejected the search query. Try simpler keywords.",
      };
    }
    return undefined;
  },

  async searchPage(query, cursor, http) {
    const body = await http(new URL(`${API_BASE}/twitter/advanced_search/page`), {
      method: "POST",
      body: { searchTerms: [query], sortBy: "Latest", next_cursor: cursor ?? "" },
    });
    const page = pageSchema.safeParse(body);
    if (!page.success || (page.data.code != null && page.data.code !== 200)) {
      throw providerErrors.unavailable(X_PROVIDER_ID, "TwexAPI returned an unexpected response");
    }
    const tweets = (page.data.data ?? []).flatMap((raw) => mapTwexTweet(raw) ?? []);
    return {
      tweets,
      nextCursor:
        tweets.length > 0 && page.data.has_next_page && page.data.next_cursor
          ? page.data.next_cursor
          : undefined,
    };
  },

  async checkKey(http) {
    await http(new URL(`${API_BASE}/balance`));
  },
};
