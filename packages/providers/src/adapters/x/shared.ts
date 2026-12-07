import { sanitizeUntrustedText, toSafeExternalUrl } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import type { NormalizedPost } from "../../contracts/provider";

export const X_PROVIDER_ID = "x";

/** twitterapi.io rejects longer queries (HTTP 400); the other services share X's own limits. */
export const MAX_X_QUERY_LENGTH = 512;
const MAX_KEYWORDS = 10;
const MAX_CONTENT_LENGTH = 5_000;

/**
 * A tweet as every search service describes it, before it becomes a LeadGrep post. Each service
 * adapter maps its own response format to this shape.
 */
export interface XTweet {
  /** Numeric tweet id as a string (never a JSON number: tweet ids exceed 2^53). */
  id: string;
  text: string;
  createdAt?: Date;
  lang?: string;
  likes?: number;
  reposts?: number;
  replies?: number;
  views?: number;
  isReply?: boolean;
  isQuote?: boolean;
  isRetweet?: boolean;
  inReplyToUsername?: string;
  conversationId?: string;
  author?: { userName?: string; name?: string; followers?: number };
  /** Links in the tweet: `short` is the t.co link in the text, when the service reports it. */
  links?: { short?: string; expanded: string }[];
  quotedText?: string;
}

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

/**
 * Parses X's classic date format ("Sat Dec 05 15:24:15 +0000 2026") and ISO 8601, including
 * microseconds ("2026-12-06T22:26:57.000000Z").
 */
export function parseXDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const classic =
    /^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2}) (\d{4})$/.exec(trimmed);
  if (classic) {
    const [, month, day, hh, mm, ss, sign, offH, offM, year] = classic;
    const monthIndex = MONTHS[month!];
    if (monthIndex === undefined) return undefined;
    const utc = Date.UTC(Number(year), monthIndex, Number(day), Number(hh), Number(mm), Number(ss));
    const offsetMs = (Number(offH) * 60 + Number(offM)) * 60_000 * (sign === "-" ? -1 : 1);
    return new Date(utc - offsetMs);
  }
  // Trim sub-millisecond digits, which not every JavaScript engine accepts.
  const iso = Date.parse(trimmed.replace(/(\.\d{3})\d+/, "$1"));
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
 * Builds as few queries as possible within the length limit, in X's search syntax (which all
 * supported services accept): `(term OR term …) -excluded since_time:<unix seconds>`.
 */
export function buildXQueries(
  keywords: string[],
  options: { excludedKeywords?: string[]; since?: Date; maxLength?: number } = {},
): string[] {
  const maxLength = options.maxLength ?? MAX_X_QUERY_LENGTH;
  const terms = [...new Set(keywords.map(toXTerm).filter(Boolean))].slice(0, MAX_KEYWORDS);
  const sinceTime = options.since
    ? `since_time:${Math.floor(options.since.getTime() / 1000)}`
    : undefined;
  const suffixParts = (options.excludedKeywords ?? [])
    .map(toXTerm)
    .filter(Boolean)
    .map((term) => `-${term}`);
  if (sinceTime) suffixParts.push(sinceTime);
  // Exclusions only save credits (results are filtered again later): drop them if too long.
  let suffix = suffixParts.join(" ");
  if (suffix.length > maxLength / 2) suffix = sinceTime ?? "";

  const queries: string[] = [];
  let group: string[] = [];
  const render = (items: string[]) => {
    const body = items.length > 1 ? `(${items.join(" OR ")})` : (items[0] ?? "");
    return suffix ? `${body} ${suffix}` : body;
  };
  for (const term of terms) {
    if (group.length > 0 && render([...group, term]).length > maxLength) {
      queries.push(render(group));
      group = [];
    }
    group.push(term);
  }
  if (group.length > 0) queries.push(render(group));
  return queries.filter((query) => query.length <= maxLength);
}

/** X encodes only these entities in tweet text. */
function decodeEntities(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function cleanText(tweet: XTweet): string {
  let text = decodeEntities(tweet.text);
  // Show where t.co links lead (only http(s) targets).
  for (const link of tweet.links ?? []) {
    const expanded = toSafeExternalUrl(link.expanded);
    if (link.short && expanded) text = text.split(link.short).join(expanded);
  }
  return sanitizeUntrustedText(text, { maxLength: MAX_CONTENT_LENGTH });
}

/**
 * Converts a tweet to a post; returns `null` for retweets and empty tweets. `via` names the search
 * service that found it (kept in the post's metadata).
 */
export function tweetToPost(tweet: XTweet, via: string): NormalizedPost | null {
  // A retweet repeats someone else's post; the original shows up in search on its own.
  if (tweet.isRetweet || !/^\d+$/.test(tweet.id)) return null;
  const content = cleanText(tweet);
  if (!content) return null;

  const handle = tweet.author?.userName?.trim() || undefined;
  const safeHandle = handle && /^\w{1,50}$/.test(handle) ? handle : undefined;
  const metadata: JsonObject = {
    type: tweet.isReply ? "reply" : tweet.isQuote ? "quote" : "post",
    via,
  };
  if (tweet.likes != null) metadata.likes = tweet.likes;
  if (tweet.reposts != null) metadata.reposts = tweet.reposts;
  if (tweet.replies != null) metadata.replies = tweet.replies;
  if (tweet.views != null) metadata.views = tweet.views;
  if (tweet.lang) metadata.lang = tweet.lang;
  if (tweet.conversationId) metadata.conversationId = tweet.conversationId;
  if (tweet.inReplyToUsername) metadata.inReplyTo = tweet.inReplyToUsername;
  if (tweet.author?.followers != null) metadata.authorFollowers = tweet.author.followers;
  const links = (tweet.links ?? []).flatMap((link) => {
    const safe = toSafeExternalUrl(link.expanded);
    return safe ? [safe] : [];
  });
  if (links.length > 0) metadata.links = links.slice(0, 10);
  const quoted = tweet.quotedText
    ? sanitizeUntrustedText(decodeEntities(tweet.quotedText), { maxLength: 1_000 })
    : "";
  if (quoted) metadata.quotedText = quoted;

  return {
    provider: X_PROVIDER_ID,
    externalId: tweet.id,
    sourceUrl: `https://x.com/${safeHandle ?? "i"}/status/${tweet.id}`,
    content,
    authorName: tweet.author?.name?.trim() || handle,
    authorHandle: handle,
    authorProfileUrl: safeHandle ? `https://x.com/${safeHandle}` : undefined,
    publishedAt: tweet.createdAt,
    metadata,
  };
}

/** Numbers some services send as strings (e.g. view counts). */
export function toCount(value: unknown): number | undefined {
  const count = typeof value === "string" ? Number(value) : value;
  return typeof count === "number" && Number.isFinite(count) && count >= 0 ? count : undefined;
}
