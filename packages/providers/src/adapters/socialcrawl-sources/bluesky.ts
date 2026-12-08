import type { NormalizedPost } from "../../contracts/provider";
import {
  baseMetadata,
  cleanText,
  toPlainQuery,
  type SocialCrawlSource,
} from "../../socialcrawl/source";
import type { UnifiedPost } from "../../socialcrawl/unified";
import { windowStart } from "./dates";

const HANDLE = /^[a-z0-9.-]{3,253}$/;
const RKEY = /^[a-z0-9]{6,20}$/;

export function blueskyPostToPost(post: UnifiedPost): NormalizedPost | null {
  const content = cleanText(post.text);
  const handle = post.authorHandle?.toLowerCase();
  if (!content || !handle || !HANDLE.test(handle) || !RKEY.test(post.id)) return null;
  const profile = `https://bsky.app/profile/${handle}`;
  return {
    provider: "bluesky",
    externalId: post.id,
    sourceUrl: `${profile}/post/${post.id}`,
    content,
    authorName: cleanText(post.authorName, 200) || handle,
    authorHandle: handle,
    authorProfileUrl: profile,
    publishedAt: post.publishedAt,
    metadata: baseMetadata(post, "post"),
  };
}

/**
 * Bluesky keyword search: `GET /v1/bluesky/search` (`query`, `sort`, `since`, `until`), 1 credit
 * per call (SocialCrawl's `/llms-bluesky.txt`). It has no cursor: older results are read by
 * setting `until` to the oldest post seen.
 */
export const blueskySource: SocialCrawlSource = {
  id: "bluesky",
  displayName: "Bluesky",
  description: "Public Bluesky posts that match your keywords.",
  homepageUrl: "https://bsky.app",
  path: "/bluesky/search",
  idPattern: RKEY,
  toQuery: toPlainQuery,
  params: ({ since, now, until }) => ({
    sort: "latest",
    since: windowStart(since, now).toISOString(),
    until: until?.toISOString(),
  }),
  paging: "until",
  maxPages: 2,
  backfillPages: 3,
  maxKeywords: 5,
  cost: "1 SocialCrawl credit per call; at most 2 calls per keyword (3 on a backfill).",
  notes: [
    "Bluesky search matches every word of a keyword: short, specific keywords find the most.",
    "Replies are limited to 300 characters on Bluesky.",
  ],
  toPost: blueskyPostToPost,
};
