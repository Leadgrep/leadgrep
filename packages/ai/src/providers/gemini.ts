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
      totalTokenCount: z.number().default(0),
    })
    .optional(),
});

/** Google Gemini via the REST `generateContent` endpoint with JSON-schema structured output. */
export function createGeminiClient(options: {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}): StructuredGenerationClient {
  return {
    provider: "gemini",
    model: options.model,
    async generateJson({ system, user, schema }) {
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
              temperature: 0.2,
              responseMimeType: "application/json",
              responseJsonSchema: schema,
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
              outputTokens: usage.candidatesTokenCount,
              totalTokens: usage.totalTokenCount,
            }
          : undefined,
      };
    },
  };
}
