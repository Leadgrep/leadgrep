import type { AITokenUsage } from "@leadgrep/types";
import { z } from "zod";
import { AIError } from "../errors";
import type { StructuredGenerationClient } from "../providers/client";
import type { ProductContext } from "../scoring/prompt";
import { buildReplyPrompt, type ReplyLead } from "./prompt";

/** Upper bound for a stored draft. Longer output is treated as unusable rather than cut off. */
export const MAX_REPLY_CHARS = 2_000;

export const REPLY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply"],
  properties: { reply: { type: "string" } },
} as const;

const replySchema = z.object({
  reply: z
    .string()
    .transform((value) =>
      value
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    )
    .pipe(z.string().min(1).max(MAX_REPLY_CHARS)),
});

/** Validates model output: a non-empty reply of at most `MAX_REPLY_CHARS`, or `null`. */
export function parseReply(raw: unknown): string | null {
  const parsed = replySchema.safeParse(raw);
  return parsed.success ? parsed.data.reply : null;
}

export interface GeneratedReply {
  reply: string;
  model: string;
  usage?: AITokenUsage;
}

/** Structurally compatible with `ReplyGenerator` from @leadgrep/core. */
export interface ReplyGenerator {
  generateReply(context: ProductContext, lead: ReplyLead): Promise<GeneratedReply>;
}

/**
 * Drafts one reply per call. A draft is only a suggestion for the user to edit and post themselves;
 * nothing is ever published. Unusable output raises a retryable `invalid_response` error, since a
 * new attempt usually succeeds.
 */
export function createReplyGenerator(client: StructuredGenerationClient): ReplyGenerator {
  return {
    async generateReply(context, lead) {
      const prompt = buildReplyPrompt(context, lead);
      const result = await client.generateJson({
        system: prompt.system,
        user: prompt.user,
        schema: REPLY_JSON_SCHEMA,
        schemaName: "suggested_reply",
        // Some variety, so "regenerate" gives a different draft.
        temperature: 0.7,
      });
      const reply = parseReply(result.data);
      if (!reply) {
        throw new AIError({
          kind: "invalid_response",
          provider: client.provider,
          message: "The AI returned an unusable reply. Please try again.",
          retryable: true,
        });
      }
      return { reply, model: client.model, usage: result.usage };
    },
  };
}
