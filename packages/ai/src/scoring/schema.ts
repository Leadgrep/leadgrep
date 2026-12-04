import {
  INTENT_CATEGORIES,
  MAX_INTENT_SCORE,
  MIN_INTENT_SCORE,
  type IntentAssessment,
} from "@leadgrep/types";
import { z } from "zod";

/**
 * JSON Schema for structured output, accepted by both Gemini (`responseJsonSchema`) and OpenAI
 * strict mode (all properties required, no additional properties). Numeric bounds are enforced
 * after parsing instead of in the schema, for compatibility.
 */
export const ASSESSMENTS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["assessments"],
  properties: {
    assessments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "intentScore",
          "intentCategory",
          "intentReason",
          "painPointSummary",
          "buyingSignals",
          "relevanceSummary",
        ],
        properties: {
          id: { type: "string" },
          intentScore: { type: "integer" },
          intentCategory: { type: "string", enum: [...INTENT_CATEGORIES] },
          intentReason: { type: "string" },
          painPointSummary: { type: "string" },
          buyingSignals: { type: "array", items: { type: "string" } },
          relevanceSummary: { type: "string" },
        },
      },
    },
  },
} as const;

const text = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .transform((value) => (value.length > max ? `${value.slice(0, max - 1)}…` : value));

const assessmentSchema = z.object({
  id: z.string(),
  intentScore: z
    .number()
    .finite()
    .transform((score) =>
      Math.min(MAX_INTENT_SCORE, Math.max(MIN_INTENT_SCORE, Math.round(score))),
    ),
  intentCategory: z.enum(INTENT_CATEGORIES),
  intentReason: text(500),
  painPointSummary: text(500),
  buyingSignals: z.array(text(200)).transform((signals) => signals.filter(Boolean).slice(0, 5)),
  relevanceSummary: text(500),
});

const responseSchema = z.object({ assessments: z.array(z.unknown()) });

/**
 * Validates model output. Malformed individual assessments and unknown ids are dropped (those posts
 * stay unscored); duplicate ids keep the first assessment.
 */
export function parseAssessments(
  raw: unknown,
  idMap: Map<string, string>,
): IntentAssessment[] | null {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) return null;
  const results = new Map<string, IntentAssessment>();
  for (const item of parsed.data.assessments) {
    const assessment = assessmentSchema.safeParse(item);
    if (!assessment.success) continue;
    const externalId = idMap.get(assessment.data.id);
    if (!externalId || results.has(externalId)) continue;
    const { id: _id, ...rest } = assessment.data;
    results.set(externalId, { externalId, ...rest });
  }
  return [...results.values()];
}
