import { htmlToText, sanitizeUntrustedText, toSafeExternalUrl } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import { z } from "zod";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderSearchRequest,
} from "../contracts/provider";
import { providerErrors } from "../errors/provider-errors";
import { fetchJson } from "../http/fetch-json";

const PROVIDER_ID = "hackernews";
const SEARCH_URL = "https://hn.algolia.com/api/v1/search_by_date";
const ITEM_URL = "https://news.ycombinator.com/item?id=";
const USER_URL = "https://news.ycombinator.com/user?id=";

/** Algolia caps hitsPerPage at 1000; LeadGrep never needs more than 100 per keyword. */
const MAX_HITS_PER_QUERY = 100;
/** Keeps one run within a handful of requests (the HN API allows 10,000 requests/hour per IP). */
const MAX_QUERIES_PER_RUN = 10;
const MAX_CONTENT_LENGTH = 20_000;

const hitSchema = z.object({
  objectID: z.string().min(1),
  created_at_i: z.number(),
  author: z.string().nullish(),
  title: z.string().nullish(),
  url: z.string().nullish(),
  story_text: z.string().nullish(),
  comment_text: z.string().nullish(),
  story_id: z.number().nullish(),
  story_title: z.string().nullish(),
  story_url: z.string().nullish(),
  parent_id: z.number().nullish(),
  points: z.number().nullish(),
  num_comments: z.number().nullish(),
  _tags: z.array(z.string()).default([]),
});

const responseSchema = z.object({ hits: z.array(z.unknown()) });

type Hit = z.infer<typeof hitSchema>;

export interface HackerNewsProviderOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

function clean(html: string | null | undefined): string {
  return html ? sanitizeUntrustedText(htmlToText(html), { maxLength: MAX_CONTENT_LENGTH }) : "";
}

/**
 * Multi-word keywords are searched as exact phrases ("crm alternative"), single words as-is.
 * Quotes and leading "-" (Algolia's exclusion operator) are removed from user input.
 */
export function toAlgoliaQuery(keyword: string): string {
  const cleaned = keyword
    .replace(/"/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.includes(" ") ? `"${cleaned}"` : cleaned;
}

/** Converts an Algolia hit to a post; returns `null` for deleted/empty items. */
export function normalizeHackerNewsHit(hit: Hit): NormalizedPost | null {
  const isComment = hit._tags.includes("comment");
  const title = isComment ? undefined : clean(hit.title) || undefined;
  const content = isComment ? clean(hit.comment_text) : clean(hit.story_text) || (title ?? "");
  if (!content) return null;

  const metadata: JsonObject = { type: isComment ? "comment" : "story" };
  if (hit.points != null) metadata.points = hit.points;
  if (hit.num_comments != null) metadata.numComments = hit.num_comments;
  if (hit.story_id != null) metadata.storyId = String(hit.story_id);
  if (isComment && hit.story_title) metadata.storyTitle = clean(hit.story_title);
  const linkedUrl = toSafeExternalUrl(isComment ? hit.story_url : hit.url);
  if (linkedUrl) metadata.linkedUrl = linkedUrl;

  const author = hit.author?.trim() || undefined;
  return {
    provider: PROVIDER_ID,
    externalId: hit.objectID,
    sourceUrl: `${ITEM_URL}${encodeURIComponent(hit.objectID)}`,
    title,
    content,
    authorName: author,
    authorHandle: author,
    authorProfileUrl: author ? `${USER_URL}${encodeURIComponent(author)}` : undefined,
    publishedAt: new Date(hit.created_at_i * 1000),
    metadata,
  };
}

/**
 * Hacker News via the public Algolia HN Search API (no credentials). Each keyword is searched
 * separately (words within a keyword must all match, no typo tolerance, URLs ignored); results are
 * merged, de-duplicated and returned newest first.
 */
export function createHackerNewsProvider(
  options: HackerNewsProviderOptions = {},
): LeadGrepProvider {
  async function searchKeyword(
    keyword: string,
    request: ProviderSearchRequest,
    hitsPerPage: number,
  ) {
    const url = new URL(SEARCH_URL);
    url.searchParams.set("query", toAlgoliaQuery(keyword));
    url.searchParams.set("advancedSyntax", "true");
    url.searchParams.set("tags", "(story,comment)");
    url.searchParams.set("hitsPerPage", String(hitsPerPage));
    url.searchParams.set("typoTolerance", "false");
    url.searchParams.set("restrictSearchableAttributes", "title,story_text,comment_text");
    url.searchParams.set("attributesToHighlight", "none");
    if (request.since) {
      url.searchParams.set(
        "numericFilters",
        `created_at_i>${Math.floor(request.since.getTime() / 1000)}`,
      );
    }

    const body = await fetchJson(url, {
      providerId: PROVIDER_ID,
      fetch: options.fetch,
      timeoutMs: options.timeoutMs,
      signal: request.signal,
    });
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success) {
      throw providerErrors.unavailable(PROVIDER_ID, "Hacker News returned an unexpected response");
    }
    // Skip individual malformed hits instead of failing the whole search.
    return parsed.data.hits.flatMap((raw) => {
      const hit = hitSchema.safeParse(raw);
      return hit.success ? [hit.data] : [];
    });
  }

  return {
    id: PROVIDER_ID,
    displayName: "Hacker News",
    capabilities: { search: true, pagination: false, incrementalSync: true },
    requiresCredentials: false,
    metadata: {
      description: "Stories and comments from Hacker News, via the public Algolia HN Search API.",
      availability: "stable",
      homepageUrl: "https://news.ycombinator.com",
      docsUrl: "https://hn.algolia.com/api",
      credentialFields: [],
      configFields: [],
      setupInstructions: ["No setup needed: Hacker News search is public."],
      notes: ["Searches up to 10 keywords per run; multi-word keywords match as exact phrases."],
    },

    async validateCredentials() {
      return { valid: true };
    },

    async searchPosts(request) {
      const keywords = [...new Set(request.keywords.map((k) => k.trim()).filter(Boolean))].slice(
        0,
        MAX_QUERIES_PER_RUN,
      );
      if (keywords.length === 0) {
        throw providerErrors.invalidRequest(
          PROVIDER_ID,
          "Add at least one keyword to search Hacker News",
        );
      }
      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const hitsPerQuery = Math.min(limit, MAX_HITS_PER_QUERY);

      const posts = new Map<string, NormalizedPost>();
      for (const keyword of keywords) {
        for (const hit of await searchKeyword(keyword, request, hitsPerQuery)) {
          const post = posts.has(hit.objectID) ? null : normalizeHackerNewsHit(hit);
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
