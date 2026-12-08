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
import type { XSearchService } from "./service";
import { X_PROVIDER_ID, type XTweet } from "./shared";

const TWEET_ID = /^\d{1,25}$/;

/** One SocialCrawl row as a tweet; `null` for malformed or deleted ones. */
export function mapSocialCrawlTweet(raw: unknown): XTweet | null {
  const post = mapUnifiedPost(raw, TWEET_ID);
  if (!post) return null;
  const { ext } = post;
  const quoted = ext.quoted_post;
  const quotedText =
    quoted && typeof quoted === "object" && "content" in quoted
      ? (quoted.content as { text?: unknown } | null)?.text
      : undefined;
  const followers = ext.author_followers;
  const text = post.text ?? "";
  return {
    id: post.id,
    text,
    createdAt: post.publishedAt,
    lang: extString(ext, "content_language"),
    likes: post.likes != null && post.likes >= 0 ? post.likes : undefined,
    reposts: post.shares,
    replies: post.comments,
    views: post.views,
    isReply: ext.in_reply_to_id != null,
    isQuote: quoted != null,
    // SocialCrawl returns original posts; a classic retweet still starts with "RT @".
    isRetweet: text.startsWith("RT @"),
    inReplyToUsername: extString(ext, "in_reply_to_username"),
    conversationId: extString(ext, "conversation_id"),
    author: {
      userName: post.authorHandle,
      name: post.authorName,
      followers: typeof followers === "number" && followers >= 0 ? followers : undefined,
    },
    quotedText: typeof quotedText === "string" ? quotedText : undefined,
  };
}

/**
 * SocialCrawl's X search: `GET /v1/twitter/search/tweets` (`query` in X's search syntax, `sort`,
 * `since`, `cursor`), 1 credit per page of about 20 tweets (SocialCrawl's `/llms-twitter.txt`).
 * The query's `since_time:` operator is sent as SocialCrawl's own `since` parameter.
 */
export const socialCrawlXService: XSearchService = {
  id: "socialcrawl",
  name: "SocialCrawl",
  homepageUrl: SOCIALCRAWL_HOMEPAGE,
  docsUrl: "https://www.socialcrawl.dev/docs/twitter",
  setup:
    "SocialCrawl: the one key that also searches LinkedIn, Reddit, Threads, Bluesky, Quora and Stack Overflow (socialcrawl.dev, 100 free credits); 1 credit per page of about 20 tweets.",
  authHeaders: socialCrawlHeaders,
  retryDelayMs: SOCIALCRAWL_RETRY_DELAY_MS,
  explainStatus: explainSocialCrawlStatus,

  async searchPage(query, cursor, http) {
    const url = new URL(`${SOCIALCRAWL_API_BASE}/twitter/search/tweets`);
    const sinceTime = /(?:^|\s)since_time:(\d{1,12})(?=\s|$)/.exec(query);
    url.searchParams.set("query", query.replace(/(?:^|\s)since_time:\d{1,12}(?=\s|$)/, "").trim());
    url.searchParams.set("sort", "latest");
    if (sinceTime) {
      url.searchParams.set("since", new Date(Number(sinceTime[1]) * 1000).toISOString());
    }
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = parseUnifiedPage(await http(url));
    if (!page) throw unexpectedSocialCrawlResponse(X_PROVIDER_ID);
    return {
      tweets: page.items.flatMap((raw) => mapSocialCrawlTweet(raw) ?? []),
      nextCursor: page.nextCursor,
    };
  },

  checkKey: checkSocialCrawlKey,
};
