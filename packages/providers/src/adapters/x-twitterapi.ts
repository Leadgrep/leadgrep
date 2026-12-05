import { sanitizeUntrustedText, toSafeExternalUrl } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import { z } from "zod";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
  ProviderSearchRequest,
} from "../contracts/provider";
import { isProviderError, providerErrors, ProviderError } from "../errors/provider-errors";
import { fetchJson } from "../http/fetch-json";

const PROVIDER_ID = "x";
const API_BASE = "https://api.twitterapi.io";
/** Documented in https://docs.twitterapi.io/api-reference/endpoint/tweet_advanced_search */
const SEARCH_URL = `${API_BASE}/twitter/tweet/advanced_search`;
/** Documented in https://docs.twitterapi.io/api-reference/endpoint/get_my_info */
const ACCOUNT_URL = `${API_BASE}/oapi/my/info`;

/** The search endpoint rejects queries longer than 512 characters (HTTP 400). */
const MAX_QUERY_LENGTH = 512;
const MAX_KEYWORDS = 10;
/** Up to 20 tweets per page; 5 pages (~100 tweets, ~$0.015) per query and run at most. */
const MAX_PAGES_PER_QUERY = 5;
const MAX_CONTENT_LENGTH = 5_000;
/**
 * twitterapi.io answers 503 now and then ("retry in a few seconds, you were not charged"), and
 * accounts that never topped up are limited to one request every 5 seconds (429). Both are retried
 * a few times, spaced so the free tier's limit is respected.
 */
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 5_500;

const authorSchema = z.object({
  id: z.string().nullish(),
  userName: z.string().nullish(),
  name: z.string().nullish(),
  followers: z.number().nullish(),
});

const tweetSchema = z.object({
  id: z.string().regex(/^\d+$/),
  text: z.string().nullish(),
  createdAt: z.string().nullish(),
  lang: z.string().nullish(),
  likeCount: z.number().nullish(),
  retweetCount: z.number().nullish(),
  replyCount: z.number().nullish(),
  quoteCount: z.number().nullish(),
  viewCount: z.number().nullish(),
  isReply: z.boolean().nullish(),
  isRetweet: z.boolean().nullish(),
  isQuote: z.boolean().nullish(),
  inReplyToUsername: z.string().nullish(),
  conversationId: z.string().nullish(),
  author: authorSchema.nullish(),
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

const searchResponseSchema = z.object({
  tweets: z.array(z.unknown()),
  has_next_page: z.boolean().nullish(),
  next_cursor: z.string().nullish(),
});

type Tweet = z.infer<typeof tweetSchema>;

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/** Parses X's classic date format ("Sat Dec 05 15:24:15 +0000 2026"); ISO 8601 also accepted. */
export function parseXDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const match =
    /^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2}) (\d{4})$/.exec(
      value.trim(),
    );
  if (match) {
    const [, month, day, hh, mm, ss, sign, offH, offM, year] = match;
    const monthIndex = MONTHS[month!];
    if (monthIndex === undefined) return undefined;
    const utc = Date.UTC(Number(year), monthIndex, Number(day), Number(hh), Number(mm), Number(ss));
    const offsetMs = (Number(offH) * 60 + Number(offM)) * 60_000 * (sign === "-" ? -1 : 1);
    return new Date(utc - offsetMs);
  }
  const iso = Date.parse(value);
  return Number.isNaN(iso) ? undefined : new Date(iso);
}

/**
 * One search term: multi-word keywords match as exact phrases, single words as-is. Characters
 * with a meaning in X's query syntax (quotes, parentheses, a leading "-", operators like "from:")
 * are removed from user input so a keyword cannot change the query.
 */
export function toXTerm(keyword: string): string {
  const cleaned = keyword
    .replace(/["()]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/(^|\s)[A-Za-z_]+:(?=\S)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  // Quoted, so a keyword like "OR" is a word and not an operator.
  return cleaned.includes(" ") || /^(OR|AND|NOT)$/.test(cleaned) ? `"${cleaned}"` : cleaned;
}

/**
 * Builds as few queries as possible within the 512-character limit:
 * `(term OR term …) -excluded since_time:<unix seconds>`.
 */
export function buildXQueries(
  keywords: string[],
  options: { excludedKeywords?: string[]; since?: Date } = {},
): string[] {
  const terms = [...new Set(keywords.map(toXTerm).filter(Boolean))].slice(0, MAX_KEYWORDS);
  const suffixParts = (options.excludedKeywords ?? [])
    .map(toXTerm)
    .filter(Boolean)
    .map((term) => `-${term}`);
  if (options.since) suffixParts.push(`since_time:${Math.floor(options.since.getTime() / 1000)}`);
  // Exclusions only save credits (results are filtered again later): drop them if too long.
  let suffix = suffixParts.join(" ");
  if (suffix.length > MAX_QUERY_LENGTH / 2) {
    suffix = options.since ? `since_time:${Math.floor(options.since.getTime() / 1000)}` : "";
  }

  const queries: string[] = [];
  let group: string[] = [];
  const render = (items: string[]) => {
    const body = items.length > 1 ? `(${items.join(" OR ")})` : (items[0] ?? "");
    return suffix ? `${body} ${suffix}` : body;
  };
  for (const term of terms) {
    if (group.length > 0 && render([...group, term]).length > MAX_QUERY_LENGTH) {
      queries.push(render(group));
      group = [];
    }
    group.push(term);
  }
  if (group.length > 0) queries.push(render(group));
  return queries.filter((query) => query.length <= MAX_QUERY_LENGTH);
}

/** X encodes only these entities in tweet text. */
function decodeEntities(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function cleanText(tweet: Tweet): string {
  let text = decodeEntities(tweet.text ?? "");
  // Show where t.co links lead (only http(s) targets).
  for (const link of tweet.entities?.urls ?? []) {
    const expanded = toSafeExternalUrl(link.expanded_url);
    if (link.url && expanded) text = text.split(link.url).join(expanded);
  }
  return sanitizeUntrustedText(text, { maxLength: MAX_CONTENT_LENGTH });
}

/** Converts a tweet to a post; returns `null` for retweets and empty tweets. */
export function normalizeTweet(tweet: Tweet): NormalizedPost | null {
  // A retweet repeats someone else's post; the original shows up in search on its own.
  if (tweet.isRetweet || tweet.retweeted_tweet) return null;
  const content = cleanText(tweet);
  if (!content) return null;

  const handle = tweet.author?.userName?.trim() || undefined;
  const safeHandle = handle && /^\w{1,50}$/.test(handle) ? handle : undefined;
  const metadata: JsonObject = { type: tweet.isReply ? "reply" : tweet.isQuote ? "quote" : "post" };
  if (tweet.likeCount != null) metadata.likes = tweet.likeCount;
  if (tweet.retweetCount != null) metadata.reposts = tweet.retweetCount;
  if (tweet.replyCount != null) metadata.replies = tweet.replyCount;
  if (tweet.viewCount != null) metadata.views = tweet.viewCount;
  if (tweet.lang) metadata.lang = tweet.lang;
  if (tweet.conversationId) metadata.conversationId = tweet.conversationId;
  if (tweet.inReplyToUsername) metadata.inReplyTo = tweet.inReplyToUsername;
  if (tweet.author?.followers != null) metadata.authorFollowers = tweet.author.followers;
  const quoted = tweet.quoted_tweet?.text
    ? sanitizeUntrustedText(decodeEntities(tweet.quoted_tweet.text), { maxLength: 1_000 })
    : "";
  if (quoted) metadata.quotedText = quoted;

  return {
    provider: PROVIDER_ID,
    externalId: tweet.id,
    sourceUrl: `https://x.com/${safeHandle ?? "i"}/status/${tweet.id}`,
    content,
    authorName: tweet.author?.name?.trim() || handle,
    authorHandle: handle,
    authorProfileUrl: safeHandle ? `https://x.com/${safeHandle}` : undefined,
    publishedAt: parseXDate(tweet.createdAt),
    metadata,
  };
}

/** Turns twitterapi.io's status codes into messages that say what to do. */
function explain(error: unknown): unknown {
  if (!isProviderError(error)) return error;
  if (error.status === 401 || error.status === 403) {
    return providerErrors.authentication(
      PROVIDER_ID,
      "twitterapi.io rejected the API key. Check the key in your twitterapi.io dashboard.",
      error.status,
    );
  }
  if (error.status === 402) {
    return new ProviderError({
      kind: "invalid_request",
      providerId: PROVIDER_ID,
      message:
        "The twitterapi.io account is out of credits. Top it up in the twitterapi.io dashboard.",
      retryable: false,
      status: 402,
    });
  }
  if (error.status === 400) {
    return providerErrors.invalidRequest(
      PROVIDER_ID,
      "twitterapi.io rejected the search query. Try simpler keywords.",
      400,
    );
  }
  return error;
}

export interface XProviderOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Waits between retries. Injectable for tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/**
 * X (Twitter) via twitterapi.io, a paid third-party API (about $0.15 per 1,000 tweets). Keywords
 * are combined into `OR` queries with `since_time` for incremental sync; results are paged up to a
 * fixed cap, de-duplicated and returned newest first. Retweets are skipped.
 */
export function createXProvider(options: XProviderOptions = {}): LeadGrepProvider {
  const sleep = options.sleep ?? defaultSleep;

  async function request(url: URL, apiKey: string, signal?: AbortSignal): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetchJson(url, {
          providerId: PROVIDER_ID,
          headers: { "x-api-key": apiKey },
          fetch: options.fetch,
          timeoutMs: options.timeoutMs ?? 30_000,
          signal,
        });
      } catch (error) {
        const retry =
          isProviderError(error) &&
          error.retryable &&
          (error.status === 503 || error.status === 429) &&
          attempt < MAX_ATTEMPTS;
        if (!retry) throw explain(error);
        await sleep(Math.max(RETRY_DELAY_MS, error.retryAfterMs ?? 0), signal);
      }
    }
  }

  function requireKey(credentials: ProviderCredentials | undefined): string {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(PROVIDER_ID, "Add a twitterapi.io API key to search X");
    }
    return apiKey;
  }

  async function searchQuery(
    query: string,
    apiKey: string,
    request_: ProviderSearchRequest,
    limit: number,
  ): Promise<Tweet[]> {
    const tweets: Tweet[] = [];
    let cursor = "";
    for (let page = 0; page < MAX_PAGES_PER_QUERY && tweets.length < limit; page++) {
      const url = new URL(SEARCH_URL);
      url.searchParams.set("query", query);
      url.searchParams.set("queryType", "Latest");
      url.searchParams.set("cursor", cursor);
      const parsed = searchResponseSchema.safeParse(await request(url, apiKey, request_.signal));
      if (!parsed.success) {
        throw providerErrors.unavailable(
          PROVIDER_ID,
          "twitterapi.io returned an unexpected response",
        );
      }
      // Skip individual malformed tweets instead of failing the whole search.
      for (const raw of parsed.data.tweets) {
        const tweet = tweetSchema.safeParse(raw);
        if (tweet.success) tweets.push(tweet.data);
      }
      if (!parsed.data.has_next_page || !parsed.data.next_cursor) break;
      cursor = parsed.data.next_cursor;
    }
    return tweets;
  }

  return {
    id: PROVIDER_ID,
    displayName: "X (Twitter)",
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: true,
    metadata: {
      description: "Public posts and replies on X, searched through twitterapi.io.",
      availability: "experimental",
      homepageUrl: "https://twitterapi.io",
      docsUrl: "https://docs.twitterapi.io",
      credentialFields: [
        {
          key: "apiKey",
          label: "twitterapi.io API key",
          description: "From your twitterapi.io dashboard.",
        },
      ],
      configFields: [],
      setupInstructions: [
        "Create an account at twitterapi.io and copy the API key from the dashboard.",
        "Paste it here, or set TWITTER_API_KEY on the server for every workspace.",
        "Accounts that never topped up are limited to one request every 5 seconds; runs still work, just slower.",
      ],
      notes: [
        "Paid third-party service, not the official X API: about $0.15 per 1,000 tweets. Each run reads at most about 100 tweets per query.",
        "Its API may change without notice.",
      ],
    },

    async validateCredentials(credentials) {
      const apiKey = requireKey(credentials);
      try {
        await request(new URL(ACCOUNT_URL), apiKey);
        return { valid: true };
      } catch (error) {
        if (isProviderError(error) && error.kind === "authentication") {
          return { valid: false, message: error.message };
        }
        throw error;
      }
    },

    async searchPosts(request_) {
      const apiKey = requireKey(request_.credentials);
      const queries = buildXQueries(request_.keywords, {
        excludedKeywords: request_.excludedKeywords,
        since: request_.since,
      });
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(PROVIDER_ID, "Add at least one keyword to search X");
      }
      const limit = Math.min(Math.max(request_.limit ?? 50, 1), 500);

      const posts = new Map<string, NormalizedPost>();
      for (const query of queries) {
        for (const tweet of await searchQuery(query, apiKey, request_, limit)) {
          const post = posts.has(tweet.id) ? null : normalizeTweet(tweet);
          if (post) posts.set(post.externalId, post);
        }
      }

      const sorted = [...posts.values()].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
      return { posts: sorted.slice(0, limit), latestPublishedAt: sorted[0]?.publishedAt };
    },
  };
}
