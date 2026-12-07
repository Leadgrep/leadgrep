import { z } from "zod";
import { providerErrors } from "../../errors/provider-errors";
import type { XSearchService } from "./service";
import { parseXDate, toCount, X_PROVIDER_ID, type XTweet } from "./shared";

const API_BASE = "https://api.socialdata.tools";

const tweetSchema = z.object({
  // `id` is also sent as a JSON number, which loses precision: only `id_str` is used.
  id_str: z.string().regex(/^\d+$/),
  full_text: z.string().nullish(),
  text: z.string().nullish(),
  tweet_created_at: z.string().nullish(),
  lang: z.string().nullish(),
  favorite_count: z.unknown().optional(),
  retweet_count: z.unknown().optional(),
  reply_count: z.unknown().optional(),
  views_count: z.unknown().optional(),
  in_reply_to_status_id_str: z.string().nullish(),
  in_reply_to_screen_name: z.string().nullish(),
  conversation_id_str: z.string().nullish(),
  is_quote_status: z.boolean().nullish(),
  quoted_status: z
    .object({ full_text: z.string().nullish(), text: z.string().nullish() })
    .nullish(),
  retweeted_status: z.unknown().nullish(),
  user: z
    .object({
      screen_name: z.string().nullish(),
      name: z.string().nullish(),
      followers_count: z.unknown().optional(),
    })
    .nullish(),
  entities: z
    .object({
      urls: z
        .array(z.object({ url: z.string().nullish(), expanded_url: z.string().nullish() }))
        .nullish(),
    })
    .nullish(),
});

const pageSchema = z.object({
  tweets: z.array(z.unknown()),
  next_cursor: z.string().nullish(),
});

export function mapSocialDataTweet(raw: unknown): XTweet | null {
  const parsed = tweetSchema.safeParse(raw);
  if (!parsed.success) return null;
  const tweet = parsed.data;
  return {
    id: tweet.id_str,
    text: tweet.full_text ?? tweet.text ?? "",
    createdAt: parseXDate(tweet.tweet_created_at),
    lang: tweet.lang ?? undefined,
    likes: toCount(tweet.favorite_count),
    reposts: toCount(tweet.retweet_count),
    replies: toCount(tweet.reply_count),
    views: toCount(tweet.views_count),
    isReply: Boolean(tweet.in_reply_to_status_id_str),
    isQuote: tweet.is_quote_status ?? undefined,
    isRetweet: Boolean(tweet.retweeted_status),
    inReplyToUsername: tweet.in_reply_to_screen_name ?? undefined,
    conversationId: tweet.conversation_id_str ?? undefined,
    author: tweet.user
      ? {
          userName: tweet.user.screen_name ?? undefined,
          name: tweet.user.name ?? undefined,
          followers: toCount(tweet.user.followers_count),
        }
      : undefined,
    links: (tweet.entities?.urls ?? []).flatMap((link) =>
      link.expanded_url ? [{ short: link.url ?? undefined, expanded: link.expanded_url }] : [],
    ),
    quotedText: tweet.quoted_status?.full_text ?? tweet.quoted_status?.text ?? undefined,
  };
}

/**
 * SocialData. Endpoint from https://docs.socialdata.tools: `GET /twitter/search` (`query`,
 * `type=Latest`, `cursor`) with `Authorization: Bearer <key>`. There is no account endpoint; requests
 * that return no data are not charged, so the key check is a search that cannot match anything.
 * "Failed to fetch data from Twitter" (HTTP 500) happens now and then and is retried.
 */
export const socialDataService: XSearchService = {
  id: "socialdata",
  name: "SocialData",
  homepageUrl: "https://socialdata.tools",
  docsUrl: "https://docs.socialdata.tools",
  setup:
    "SocialData: key from the dashboard at socialdata.tools; $0.20 per 1,000 tweets, failed and empty searches are free.",
  authHeaders: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  retryDelayMs: 3_000,

  explainStatus(status) {
    if (status === 401 || status === 403) {
      return { kind: "authentication", message: "SocialData rejected the API key." };
    }
    if (status === 402) {
      return {
        kind: "invalid_request",
        message: "The SocialData balance is too low. Add funds in its dashboard.",
      };
    }
    if (status === 400 || status === 422) {
      return {
        kind: "invalid_request",
        message: "SocialData rejected the search query. Try simpler keywords.",
      };
    }
    return undefined;
  },

  async searchPage(query, cursor, http) {
    const url = new URL(`${API_BASE}/twitter/search`);
    url.searchParams.set("query", query);
    url.searchParams.set("type", "Latest");
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = pageSchema.safeParse(await http(url));
    if (!page.success) {
      throw providerErrors.unavailable(X_PROVIDER_ID, "SocialData returned an unexpected response");
    }
    return {
      tweets: page.data.tweets.flatMap((raw) => mapSocialDataTweet(raw) ?? []),
      nextCursor: page.data.next_cursor || undefined,
    };
  },

  async checkKey(http) {
    // Matches nothing (posts from tomorrow), so it costs nothing.
    const url = new URL(`${API_BASE}/twitter/search`);
    const tomorrow = Math.floor(Date.now() / 1000) + 86_400;
    url.searchParams.set("query", `leadgrep since_time:${tomorrow}`);
    url.searchParams.set("type", "Latest");
    await http(url);
  },
};
