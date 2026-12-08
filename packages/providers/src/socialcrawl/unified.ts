import { z } from "zod";

/**
 * SocialCrawl's unified post shape, shared by every platform: `data.items[].post` with `id`, `url`,
 * `content.text`, `author`, `engagement`, `published_at` and platform extras in `ext`; paging in
 * `pagination` (`next_cursor`, `has_more`, `page_size`). Only the fields LeadGrep reads are checked;
 * a malformed field is dropped rather than failing the row.
 */
const text = z.string().nullish().catch(undefined);
const count = z.number().finite().nullish().catch(undefined);

const itemSchema = z.object({
  post: z.object({
    // Always a string: numeric ids (tweets, Threads) exceed what a JSON number holds exactly.
    id: z.string(),
    url: text,
    content: z.object({ text }).nullish().catch(undefined),
    author: z.object({ username: text, display_name: text, url: text }).nullish().catch(undefined),
    engagement: z
      .object({ views: count, likes: count, comments: count, shares: count })
      .nullish()
      .catch(undefined),
    flags: z.object({ deleted: z.boolean().nullish() }).nullish().catch(undefined),
    published_at: z.union([z.string(), z.number().finite()]).nullish().catch(undefined),
    ext: z.record(z.string(), z.unknown()).nullish().catch(undefined),
  }),
});

const pageSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(z.unknown()) }),
  // A page emptied by `since` is free and reports `page_size: 0`, `has_more: false`.
  pagination: z
    .object({
      next_cursor: z.string().nullish().catch(undefined),
      has_more: z.boolean().nullish().catch(undefined),
      page_size: z.number().int().nonnegative().nullish().catch(undefined),
      typical_page_size: z.number().int().nonnegative().nullish().catch(undefined),
    })
    .nullish()
    .catch(undefined),
});

/** One post as every SocialCrawl platform describes it. */
export interface UnifiedPost {
  id: string;
  url?: string;
  text?: string;
  authorName?: string;
  /** Username or handle, e.g. `jane.bsky.social`. */
  authorHandle?: string;
  authorUrl?: string;
  publishedAt?: Date;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  /** Platform-specific extras (Reddit's `title` and `subreddit`, Stack Overflow's `tags`, …). */
  ext: Record<string, unknown>;
}

export interface UnifiedPage {
  /** Raw rows; map them with `mapUnifiedPost`. */
  items: unknown[];
  /** Absent when SocialCrawl reports no more results. */
  nextCursor?: string;
  /** Whether SocialCrawl says more results exist (false when it says not or does not say). */
  hasMore: boolean;
  /** Rows a full page holds, when SocialCrawl says; a shorter page means `since` cut it short. */
  pageSize?: number;
}

export function toDate(value: string | number | null | undefined): Date | undefined {
  if (value == null || value === "") return undefined;
  // Epoch numbers may be seconds or milliseconds.
  const date =
    typeof value === "number" ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** `null` when the body is not a successful SocialCrawl page. */
export function parseUnifiedPage(raw: unknown): UnifiedPage | null {
  const page = pageSchema.safeParse(raw);
  if (!page.success) return null;
  const { pagination } = page.data;
  return {
    items: page.data.data.items,
    nextCursor: (pagination?.has_more !== false && pagination?.next_cursor) || undefined,
    hasMore: pagination?.has_more === true,
    pageSize: pagination?.page_size ?? undefined,
  };
}

/** One row; `null` for malformed or deleted posts, or ids that fail `idPattern`. */
export function mapUnifiedPost(raw: unknown, idPattern: RegExp): UnifiedPost | null {
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { post } = parsed.data;
  if (post.flags?.deleted || !idPattern.test(post.id)) return null;
  const nonNegative = (value: number | null | undefined) =>
    value != null && value >= 0 ? value : undefined;
  return {
    id: post.id,
    url: post.url ?? undefined,
    text: post.content?.text ?? undefined,
    authorName: post.author?.display_name ?? undefined,
    authorHandle: post.author?.username ?? undefined,
    authorUrl: post.author?.url ?? undefined,
    publishedAt: toDate(post.published_at),
    views: nonNegative(post.engagement?.views),
    // Stack Overflow reports a question's score here, which can be negative.
    likes: post.engagement?.likes ?? undefined,
    comments: nonNegative(post.engagement?.comments),
    shares: nonNegative(post.engagement?.shares),
    ext: post.ext ?? {},
  };
}

/** A string field of `ext`, trimmed; `undefined` when absent or not a string. */
export function extString(ext: Record<string, unknown>, key: string): string | undefined {
  const value = ext[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
