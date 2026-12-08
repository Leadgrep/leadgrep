import { z } from "zod";

export const idSchema = z.uuid({ error: "Invalid id" });

/** Trimmed text; empty/whitespace-only input becomes `null`. */
export const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/**
 * List of short strings (keywords, competitors, pain points):
 * trimmed, blanks dropped, case-insensitive duplicates removed (first spelling kept).
 */
export const stringList = (options: { maxItems: number; maxLength: number }) =>
  z
    .array(z.string().trim().max(options.maxLength))
    .transform((items) => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const item of items) {
        const key = item.toLowerCase();
        if (item.length === 0 || seen.has(key)) continue;
        seen.add(key);
        result.push(item);
      }
      return result;
    })
    .pipe(z.array(z.string()).max(options.maxItems));

/**
 * Optional public website URL. Accepts bare domains ("example.com") by assuming https.
 * Only http(s) URLs are accepted.
 */
export const websiteUrl = z
  .string()
  .trim()
  .max(2048)
  .nullish()
  .transform((value) => {
    if (!value) return null;
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  })
  .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).nullable());

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/** Pagination from query-string values. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type PaginationInput = z.infer<typeof paginationSchema>;

/**
 * Wraps a query-string schema so empty values count as unset. HTML GET forms send every field,
 * so "Any" options arrive as `minScore=` or `projectId=`; without this, one empty field would make
 * the whole query invalid.
 */
export const ignoringEmptyQueryValues = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) =>
      value !== null && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).filter(
              ([, entry]) => !(typeof entry === "string" && entry.trim() === ""),
            ),
          )
        : value,
    schema,
  );

/** Accepts `a,b` strings or repeated query values and returns a clean string array. */
export const queryList = <T extends z.ZodType<unknown, string>>(item: T) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((value) =>
      (Array.isArray(value) ? value : (value?.split(",") ?? []))
        .map((entry) => entry.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item));

/** Provider ids are open-ended (other distributions may add providers) but must be slug-like. */
export const providerIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{0,48}$/, "Invalid provider id");
