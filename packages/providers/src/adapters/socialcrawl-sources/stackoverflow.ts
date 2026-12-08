import type { NormalizedPost } from "../../contracts/provider";
import {
  baseMetadata,
  cleanText,
  toPlainQuery,
  type SocialCrawlSource,
} from "../../socialcrawl/source";
import { extString, type UnifiedPost } from "../../socialcrawl/unified";
import { windowStart } from "./dates";

const QUESTION_URL = /^https:\/\/stackoverflow\.com\/questions\/\d{1,12}(?:\/[A-Za-z0-9_%.-]*)?$/;

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export function stackOverflowQuestionToPost(post: UnifiedPost): NormalizedPost | null {
  const title = cleanText(post.text && decodeEntities(post.text), 500);
  if (!title) return null;
  const excerpt = cleanText(decodeEntities(extString(post.ext, "description") ?? ""));
  const metadata = baseMetadata(post, "question");
  // Stack Overflow's "likes" are the question's score.
  delete metadata.likes;
  if (post.likes != null) metadata.score = post.likes;
  const tags = Array.isArray(post.ext.tags)
    ? post.ext.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 10)
    : [];
  if (tags.length > 0) metadata.tags = tags;
  const details = post.ext.stackoverflow;
  if (details && typeof details === "object" && "is_answered" in details) {
    metadata.answered = details.is_answered === true;
  }
  return {
    provider: "stackoverflow",
    externalId: post.id,
    sourceUrl:
      post.url && QUESTION_URL.test(post.url)
        ? post.url
        : `https://stackoverflow.com/questions/${post.id}`,
    title,
    content: excerpt ? `${title}\n\n${excerpt}` : title,
    authorName: cleanText(post.authorName, 200) || undefined,
    publishedAt: post.publishedAt,
    metadata,
  };
}

/**
 * Stack Overflow question search: `GET /v1/stackoverflow/search` (`query`, `sort`, `since`,
 * `limit` ≤ 100), 1 credit per call (SocialCrawl's `/llms-stackoverflow.txt`).
 */
export const stackOverflowSource: SocialCrawlSource = {
  id: "stackoverflow",
  displayName: "Stack Overflow",
  description: "Stack Overflow questions that match your keywords. Best for developer tools.",
  homepageUrl: "https://stackoverflow.com",
  path: "/stackoverflow/search",
  idPattern: /^\d{1,12}$/,
  toQuery: toPlainQuery,
  params: ({ since, now }) => ({
    sort: "creation",
    since: windowStart(since, now).toISOString(),
    limit: "30",
  }),
  paging: "none",
  maxPages: 1,
  backfillPages: 1,
  maxKeywords: 5,
  cost: "1 SocialCrawl credit per keyword and run (up to 30 newest questions each).",
  notes: [
    "Finds questions (title and an excerpt). Stack Overflow does not allow promotion: answer the question.",
  ],
  toPost: stackOverflowQuestionToPost,
};
