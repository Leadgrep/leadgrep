import type { NormalizedPost } from "../../contracts/provider";
import {
  baseMetadata,
  cleanText,
  toPlainQuery,
  type SocialCrawlSource,
} from "../../socialcrawl/source";
import type { UnifiedPost } from "../../socialcrawl/unified";
import { windowStart } from "./dates";

/** Questions on www.quora.com only: Quora "Spaces" on their own subdomains are mostly spam. */
const QUESTION_URL =
  /^https:\/\/(?:www\.)?quora\.com\/(?:unanswered\/)?[A-Za-z0-9%_.,'!?-]{4,300}$/;

/** Quora's search time filter: the narrowest one that still reaches back to `since`. */
export function quoraTimeFor(since: Date, now: Date): "day" | "week" | "month" | "year" | "all" {
  const hours = (now.getTime() - since.getTime()) / 3_600_000;
  if (hours <= 24) return "day";
  if (hours <= 24 * 7) return "week";
  if (hours <= 24 * 31) return "month";
  if (hours <= 24 * 365) return "year";
  return "all";
}

export function quoraQuestionToPost(post: UnifiedPost): NormalizedPost | null {
  const question = cleanText(post.text, 1_000);
  const url = post.url?.split(/[?#]/)[0];
  if (!question || !url || !QUESTION_URL.test(url)) return null;
  const metadata = baseMetadata(post, "question");
  if (url.includes("/unanswered/")) metadata.unanswered = true;
  return {
    provider: "quora",
    externalId: post.id,
    sourceUrl: url,
    title: question,
    content: question,
    // Quora's search does not name who asked.
    publishedAt: post.publishedAt,
    metadata,
  };
}

/**
 * Quora question search: `GET /v1/quora/search` (`query`, `time`, `limit` ≤ 10), 5 credits per call
 * and no paging (SocialCrawl's `/llms-quora.txt`).
 */
export const quoraSource: SocialCrawlSource = {
  id: "quora",
  displayName: "Quora",
  description: "Quora questions that match your keywords: people asking for recommendations.",
  homepageUrl: "https://www.quora.com",
  path: "/quora/search",
  idPattern: /^\d{1,20}$/,
  toQuery: toPlainQuery,
  params: ({ since, now }) => ({ time: quoraTimeFor(windowStart(since, now), now), limit: "10" }),
  paging: "none",
  maxPages: 1,
  backfillPages: 1,
  maxKeywords: 5,
  cost: "5 SocialCrawl credits per keyword and run (up to 10 questions each).",
  notes: [
    "Finds questions, not answers. Quora is slow to answer searches: a run can take a minute.",
    "The most expensive source per call: keep Quora monitors to few keywords and a slow schedule.",
  ],
  toPost: quoraQuestionToPost,
};
