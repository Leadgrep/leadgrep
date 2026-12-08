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
import type { RedditPost, RedditSearchService } from "./service";

const PROVIDER_ID = "reddit";
const POST_ID = /^[a-z0-9]{1,16}$/;

/** One SocialCrawl row as a Reddit post; `null` for malformed or deleted ones. */
export function mapSocialCrawlRedditPost(raw: unknown): RedditPost | null {
  const post = mapUnifiedPost(raw, POST_ID);
  if (!post) return null;
  const { ext } = post;
  const title = extString(ext, "title") ?? "";
  // `content.text` is the title and body together; `ext.selftext` is the body alone.
  const body = typeof ext.selftext === "string" ? ext.selftext : undefined;
  let permalink: string | undefined;
  try {
    const url = post.url ? new URL(post.url) : undefined;
    if (url && /(^|\.)reddit\.com$/.test(url.hostname)) permalink = url.pathname;
  } catch {
    permalink = undefined;
  }
  const ratio = ext.upvote_ratio;
  const postType = extString(ext, "post_type");
  return {
    id: post.id,
    title,
    text: body ?? (title ? undefined : post.text),
    author: post.authorHandle,
    subreddit: extString(ext, "subreddit"),
    permalink,
    createdAt: post.publishedAt,
    score: post.likes,
    comments: post.comments,
    upvoteRatio: typeof ratio === "number" && ratio >= 0 ? ratio : undefined,
    flair: extString(ext, "flair"),
    isSelf: postType ? postType === "text" : undefined,
  };
}

/**
 * SocialCrawl's Reddit search: `GET /v1/reddit/search` (`query`, `sort`, `timeframe`, `cursor`),
 * 1 credit per page of 25 posts (SocialCrawl's `/llms-reddit.txt`).
 */
export const socialCrawlRedditService: RedditSearchService = {
  id: "socialcrawl",
  name: "SocialCrawl",
  homepageUrl: SOCIALCRAWL_HOMEPAGE,
  docsUrl: "https://www.socialcrawl.dev/docs/reddit",
  setup:
    "SocialCrawl: the one key that also searches LinkedIn, X, Threads, Bluesky, Quora and Stack Overflow (socialcrawl.dev, 100 free credits); 1 credit per page of 25 posts.",
  authHeaders: socialCrawlHeaders,
  retryDelayMs: SOCIALCRAWL_RETRY_DELAY_MS,
  explainStatus: explainSocialCrawlStatus,

  async searchPage(query, window, cursor, http) {
    const url = new URL(`${SOCIALCRAWL_API_BASE}/reddit/search`);
    url.searchParams.set("query", query);
    url.searchParams.set("sort", "new");
    url.searchParams.set("timeframe", window);
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = parseUnifiedPage(await http(url));
    if (!page) throw unexpectedSocialCrawlResponse(PROVIDER_ID);
    return {
      posts: page.items.flatMap((raw) => mapSocialCrawlRedditPost(raw) ?? []),
      nextCursor: page.nextCursor,
    };
  },

  checkKey: checkSocialCrawlKey,
};
