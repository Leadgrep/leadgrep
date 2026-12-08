import { POLLING_INTERVALS_MINUTES } from "@leadgrep/types";
import { z } from "zod";
import { idSchema, nullableText, providerIdSchema, stringList } from "./common";

const keywordList = stringList({ maxItems: 50, maxLength: 100 });

const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Websites as bare hostnames: `https://www.Example.com/forum` → `example.com`. */
export const domainListSchema = z
  .array(
    z
      .string()
      .trim()
      .max(300)
      .transform((value) =>
        value
          .toLowerCase()
          .replace(/^[a-z]+:\/\//, "")
          .replace(/[/?#:].*$/, "")
          .replace(/^www\./, ""),
      )
      .pipe(z.string().regex(HOSTNAME, "Enter websites like example.com")),
  )
  .transform((domains) => [...new Set(domains)])
  .pipe(z.array(z.string()).max(20, "List at most 20 websites"));

export const pollingIntervalSchema = z.literal(POLLING_INTERVALS_MINUTES, {
  error: `Polling interval must be one of: ${POLLING_INTERVALS_MINUTES.join(", ")} minutes`,
});

export const platformsSchema = z
  .array(providerIdSchema)
  .min(1, "Select at least one provider")
  .max(20)
  .transform((ids) => [...new Set(ids)]);

const monitorFields = {
  name: z.string().trim().min(1, "Name is required").max(120),
  description: nullableText(2000),
  keywords: keywordList,
  excludedKeywords: keywordList,
  matchKeywords: keywordList,
  domains: domainListSchema,
  booleanQuery: nullableText(500),
  platforms: platformsSchema,
  pollingIntervalMinutes: pollingIntervalSchema,
  isActive: z.boolean(),
};

const hasSearchTerms = (value: { keywords?: string[]; booleanQuery?: string | null }) =>
  (value.keywords?.length ?? 0) > 0 || Boolean(value.booleanQuery);

export const createMonitorSchema = z
  .object({
    ...monitorFields,
    projectId: idSchema,
    description: monitorFields.description.default(null),
    keywords: monitorFields.keywords.default([]),
    excludedKeywords: monitorFields.excludedKeywords.default([]),
    matchKeywords: monitorFields.matchKeywords.default([]),
    domains: monitorFields.domains.default([]),
    booleanQuery: monitorFields.booleanQuery.default(null),
    pollingIntervalMinutes: monitorFields.pollingIntervalMinutes.default(60),
    isActive: monitorFields.isActive.default(true),
  })
  .refine(hasSearchTerms, {
    message: "Add at least one keyword or a boolean query",
    path: ["keywords"],
  });

/**
 * Partial update. Whether the merged monitor still has search terms is checked by
 * the core use case, which knows the stored values.
 */
export const updateMonitorSchema = z
  .object(monitorFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, "No fields to update");

/** The longest backfill a manual run may request. */
export const MAX_BACKFILL_DAYS = 30;

/** Options of a manual run. `backfillDays` looks back that many days instead of from the last run. */
export const runMonitorSchema = z
  .object({
    backfillDays: z
      .number()
      .int()
      .min(1, "Backfill at least 1 day")
      .max(MAX_BACKFILL_DAYS, `Backfill at most ${MAX_BACKFILL_DAYS} days`)
      .optional(),
  })
  .strict();
export type RunMonitorInput = z.input<typeof runMonitorSchema>;

/** What callers send (fields with defaults are optional). */
export type CreateMonitorInput = z.input<typeof createMonitorSchema>;
/** Validated, normalized result of parsing `CreateMonitorInput`. */
export type CreateMonitorData = z.output<typeof createMonitorSchema>;
/** What callers send (fields with defaults are optional). */
export type UpdateMonitorInput = z.input<typeof updateMonitorSchema>;
/** Validated, normalized result of parsing `UpdateMonitorInput`. */
export type UpdateMonitorData = z.output<typeof updateMonitorSchema>;
