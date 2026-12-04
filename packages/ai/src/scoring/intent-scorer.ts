import type { AITokenUsage, IntentAssessment, NormalizedPost } from "@leadgrep/types";
import { isAIError } from "../errors";
import type { StructuredGenerationClient } from "../providers/client";
import { buildScoringPrompt, type ProductContext } from "./prompt";
import { ASSESSMENTS_JSON_SCHEMA, parseAssessments } from "./schema";

/** Structurally compatible with `IntentScorer` from @leadgrep/core. */
export interface IntentScorer {
  scorePosts(
    context: ProductContext,
    posts: NormalizedPost[],
  ): Promise<{ assessments: IntentAssessment[]; usage?: AITokenUsage }>;
}

/**
 * Scores a batch of posts in one request. Authentication, quota and availability errors propagate
 * (the queue retries or fails the run). If the model's output is unusable — blocked, refused or
 * invalid — the batch returns no assessments, so its posts are stored unscored instead of lost.
 */
export function createIntentScorer(client: StructuredGenerationClient): IntentScorer {
  return {
    async scorePosts(context, posts) {
      if (posts.length === 0) return { assessments: [] };
      const prompt = buildScoringPrompt(context, posts);
      try {
        const result = await client.generateJson({
          system: prompt.system,
          user: prompt.user,
          schema: ASSESSMENTS_JSON_SCHEMA,
          schemaName: "intent_assessments",
        });
        return {
          assessments: parseAssessments(result.data, prompt.idMap) ?? [],
          usage: result.usage,
        };
      } catch (error) {
        if (isAIError(error) && error.kind === "invalid_response" && !error.retryable) {
          return { assessments: [] };
        }
        throw error;
      }
    },
  };
}
