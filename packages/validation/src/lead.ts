import {
  LEAD_SORT_FIELDS,
  LEAD_STATUSES,
  MAX_INTENT_SCORE,
  MIN_INTENT_SCORE,
} from "@leadgrep/types";
import { z } from "zod";
import {
  idSchema,
  ignoringEmptyQueryValues,
  paginationSchema,
  providerIdSchema,
  queryList,
} from "./common";

export const leadStatusSchema = z.enum(LEAD_STATUSES);

export const updateLeadSchema = z.object({
  status: leadStatusSchema,
});

const scoreSchema = z.coerce.number().int().min(MIN_INTENT_SCORE).max(MAX_INTENT_SCORE);

const leadListQueryFields = paginationSchema
  .extend({
    search: z.string().trim().max(200).optional(),
    providers: queryList(providerIdSchema),
    statuses: queryList(leadStatusSchema),
    projectId: idSchema.optional(),
    monitorId: idSchema.optional(),
    runId: idSchema.optional(),
    minScore: scoreSchema.optional(),
    maxScore: scoreSchema.optional(),
    /** Default: highest intent first for one run's leads, newest discovered otherwise. */
    sort: z.enum(LEAD_SORT_FIELDS).optional(),
  })
  .refine(
    (value) =>
      value.minScore === undefined ||
      value.maxScore === undefined ||
      value.minScore <= value.maxScore,
    { message: "minScore must not exceed maxScore", path: ["minScore"] },
  )
  .transform((value) => ({
    ...value,
    sort: value.sort ?? (value.runId ? ("score" as const) : ("newest" as const)),
  }));

/** Lead inbox query parameters (parsed from the URL search string; empty values count as unset). */
export const leadListQuerySchema = ignoringEmptyQueryValues(leadListQueryFields);

/** What callers send (fields with defaults are optional). */
export type UpdateLeadInput = z.input<typeof updateLeadSchema>;
/** Validated, normalized result of parsing `UpdateLeadInput`. */
export type UpdateLeadData = z.output<typeof updateLeadSchema>;
export type LeadListQuery = z.infer<typeof leadListQueryFields>;
