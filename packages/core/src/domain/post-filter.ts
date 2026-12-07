import type { NormalizedPost } from "@leadgrep/types";
import { matchesBooleanQuery, normalizeForMatching, type BooleanQueryNode } from "./boolean-query";

/** Longest content stored per lead; providers occasionally return very long posts. */
export const MAX_LEAD_CONTENT_LENGTH = 20_000;
const MAX_TITLE_LENGTH = 500;

export type PostRejectionReason = "empty" | "excluded_keyword" | "query_mismatch" | "duplicate";

export interface PostFilterRules {
  /** Monitor and project exclusions; any match (case-insensitive substring) rejects the post. */
  excludedKeywords: string[];
  /** Parsed monitor boolean query; posts must match it when present. */
  booleanQuery?: BooleanQueryNode;
  /**
   * Without a boolean query, posts must contain at least one of these (case-insensitive phrase).
   * Providers' own search is often looser (word-level, stemming), so this keeps results precise.
   */
  keywords?: string[];
  /** When non-empty, replaces `keywords` for matching (the monitor's match keywords). */
  matchKeywords?: string[];
}

export interface PostFilterResult {
  accepted: NormalizedPost[];
  rejected: { post: NormalizedPost; reason: PostRejectionReason }[];
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Trims and bounds post text. Adapters already convert HTML to plain text. */
export function tidyPost(post: NormalizedPost): NormalizedPost {
  const title = post.title?.trim();
  return {
    ...post,
    title: title ? truncate(title, MAX_TITLE_LENGTH) : undefined,
    content: truncate(post.content.trim(), MAX_LEAD_CONTENT_LENGTH),
  };
}

/**
 * Applies a monitor's rules to fetched posts: drops empty posts, duplicates within the batch,
 * posts containing excluded keywords and posts that do not match the boolean query (or, without
 * one, contain none of the match keywords, else none of the keywords).
 */
export function filterPosts(posts: NormalizedPost[], rules: PostFilterRules): PostFilterResult {
  const excluded = rules.excludedKeywords
    .map((keyword) => normalizeForMatching(keyword.trim()))
    .filter(Boolean);
  const matchKeywords = rules.matchKeywords?.length ? rules.matchKeywords : rules.keywords;
  const keywords = (matchKeywords ?? [])
    .map((keyword) => normalizeForMatching(keyword.trim()))
    .filter(Boolean);
  const seen = new Set<string>();
  const result: PostFilterResult = { accepted: [], rejected: [] };

  for (const raw of posts) {
    const post = tidyPost(raw);
    const reject = (reason: PostRejectionReason) => result.rejected.push({ post, reason });

    if (!post.content && !post.title) {
      reject("empty");
      continue;
    }
    if (seen.has(post.externalId)) {
      reject("duplicate");
      continue;
    }
    seen.add(post.externalId);

    const text = normalizeForMatching(`${post.title ?? ""}\n${post.content}`);
    if (excluded.some((keyword) => text.includes(keyword))) {
      reject("excluded_keyword");
      continue;
    }
    if (rules.booleanQuery) {
      if (!matchesBooleanQuery(rules.booleanQuery, text)) {
        reject("query_mismatch");
        continue;
      }
    } else if (keywords.length > 0 && !keywords.some((keyword) => text.includes(keyword))) {
      reject("query_mismatch");
      continue;
    }
    result.accepted.push(post);
  }
  return result;
}
