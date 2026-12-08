import type { NormalizedPost } from "../../contracts/provider";
import {
  baseMetadata,
  cleanText,
  toPlainQuery,
  type SocialCrawlSource,
} from "../../socialcrawl/source";
import type { UnifiedPost } from "../../socialcrawl/unified";
import { isoDay, windowStart } from "./dates";

const POST_URL =
  /^https:\/\/www\.threads\.(?:com|net)\/@[A-Za-z0-9._]{1,40}\/post\/[A-Za-z0-9_-]{5,40}\/?$/;
const HANDLE = /^[A-Za-z0-9._]{1,40}$/;

export function threadsPostToPost(post: UnifiedPost): NormalizedPost | null {
  const content = cleanText(post.text);
  // Threads posts are addressed by a short code, not the numeric id: without a valid link there
  // is nothing to open.
  if (!content || !post.url || !POST_URL.test(post.url)) return null;
  const handle =
    post.authorHandle && HANDLE.test(post.authorHandle) ? post.authorHandle : undefined;
  const metadata = baseMetadata(post, post.ext.in_reply_to_id ? "reply" : "post");
  return {
    provider: "threads",
    externalId: post.id,
    sourceUrl: post.url,
    content,
    authorName: cleanText(post.authorName, 200) || handle,
    authorHandle: handle,
    authorProfileUrl: handle ? `https://www.threads.com/@${handle}` : undefined,
    publishedAt: post.publishedAt,
    metadata,
  };
}

/**
 * Threads keyword search: `GET /v1/threads/search` (`query`, `start_date`, `cursor`), 1 credit for
 * a window of about 15 posts (SocialCrawl's `/llms-threads.txt`).
 */
export const threadsSource: SocialCrawlSource = {
  id: "threads",
  displayName: "Threads",
  description: "Public Threads posts that match your keywords.",
  homepageUrl: "https://www.threads.com",
  path: "/threads/search",
  idPattern: /^\d{6,25}$/,
  toQuery: toPlainQuery,
  params: ({ since, now, cursor }) => ({ start_date: isoDay(windowStart(since, now)), cursor }),
  paging: "cursor",
  maxPages: 2,
  backfillPages: 3,
  maxKeywords: 5,
  cost: "1 SocialCrawl credit per page of about 15 posts; at most 2 pages per keyword (3 on a backfill).",
  notes: ["Searches posts and replies, up to 5 keywords per run."],
  toPost: threadsPostToPost,
};
