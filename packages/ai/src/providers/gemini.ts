import { z } from "zod";
import { AIError } from "../errors";
import { postJson } from "../http";
import type { StructuredGenerationClient } from "./client";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })).default([]) })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .default([]),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().default(0),
      candidatesTokenCount: z.number().default(0),
      /** Billed as output tokens but reported separately. */
      thoughtsTokenCount: z.number().default(0),
      totalTokenCount: z.number().default(0),
    })
    .optional(),
});

/**
 * Gemini 3+ "thinks" at a high level by default, which made scoring slow and erratic in practice
 * (one 10-post batch spent 7.5k thinking tokens and took 64s; with "low": 7–11s and no thinking
 * tokens). Scoring needs no deep reasoning, so we ask for "low". Gemini 1.x/2.x models use a
 * different setting (`thinkingBudget`) and reject `thinkingLevel`, so they get none.
 */
export function geminiThinkingConfig(model: string): { thinkingLevel: "low" } | undefined {
  return /^(models\/)?gemini-[12](\.|-)/.test(model) ? undefined : { thinkingLevel: "low" };
}

/** Google Gemini via the REST `generateContent` endpoint with JSON-schema structured output. */
export function createGeminiClient(options: {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}): StructuredGenerationClient {
  const thinkingConfig = geminiThinkingConfig(options.model);
  return {
    provider: "gemini",
    model: options.model,
    async generateJson({ system, user, schema, temperature }) {
      const raw = await postJson(
        `${API_BASE}/${encodeURIComponent(options.model)}:generateContent`,
        {
          provider: "gemini",
          headers: { "x-goog-api-key": options.apiKey },
          timeoutMs: options.timeoutMs ?? 60_000,
          fetch: options.fetch,
          body: {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: {
              temperature: temperature ?? 0.2,
              responseMimeType: "application/json",
              responseJsonSchema: schema,
              ...(thinkingConfig ? { thinkingConfig } : {}),
            },
          },
        },
      );

      const parsed = responseSchema.safeParse(raw);
      const candidate = parsed.success ? parsed.data.candidates[0] : undefined;
      const output = candidate?.content?.parts.map((part) => part.text ?? "").join("") ?? "";
      if (!parsed.success || !output) {
        const reason = parsed.success
          ? (parsed.data.promptFeedback?.blockReason ?? candidate?.finishReason ?? "empty output")
          : "unexpected response shape";
        throw new AIError({
          kind: "invalid_response",
          provider: "gemini",
          message: `Google Gemini returned no usable output (${reason})`,
          retryable: false,
        });
      }

      let data: unknown;
      try {
        data = JSON.parse(output);
      } catch (cause) {
        throw new AIError({
          kind: "invalid_response",
          provider: "gemini",
          message: "Google Gemini returned malformed JSON",
          retryable: true,
          cause,
        });
      }
      const usage = parsed.data.usageMetadata;
      return {
        data,
        usage: usage
          ? {
              inputTokens: usage.promptTokenCount,
              outputTokens: usage.candidatesTokenCount + usage.thoughtsTokenCount,
              totalTokens: usage.totalTokenCount,
            }
          : undefined,
      };
    },
  };
}
