import { z } from "zod";
import { AIError } from "../errors";
import { postJson } from "../http";
import type { StructuredGenerationClient } from "./client";

const API_URL = "https://api.openai.com/v1/responses";

const responseSchema = z.object({
  status: z.string().optional(),
  incomplete_details: z.object({ reason: z.string().optional() }).nullish(),
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z
          .array(
            z.object({
              type: z.string(),
              text: z.string().optional(),
              refusal: z.string().optional(),
            }),
          )
          .optional(),
      }),
    )
    .default([]),
  usage: z
    .object({
      input_tokens: z.number().default(0),
      output_tokens: z.number().default(0),
      total_tokens: z.number().default(0),
    })
    .nullish(),
});

/** OpenAI via the Responses API with strict JSON-schema structured output. Responses are not stored. */
export function createOpenAIClient(options: {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** For OpenAI-compatible gateways. Default: https://api.openai.com/v1/responses */
  url?: string;
}): StructuredGenerationClient {
  return {
    provider: "openai",
    model: options.model,
    async generateJson({ system, user, schema, schemaName }) {
      const raw = await postJson(options.url ?? API_URL, {
        provider: "openai",
        headers: { authorization: `Bearer ${options.apiKey}` },
        timeoutMs: options.timeoutMs ?? 60_000,
        fetch: options.fetch,
        body: {
          model: options.model,
          instructions: system,
          input: user,
          store: false,
          text: { format: { type: "json_schema", name: schemaName, schema, strict: true } },
        },
      });

      const parsed = responseSchema.safeParse(raw);
      const contents = parsed.success
        ? parsed.data.output
            .filter((item) => item.type === "message")
            .flatMap((item) => item.content ?? [])
        : [];
      const refusal = contents.find((part) => part.type === "refusal")?.refusal;
      const output = contents
        .filter((part) => part.type === "output_text")
        .map((part) => part.text ?? "")
        .join("");

      if (!parsed.success || refusal || !output || parsed.data.status === "incomplete") {
        const reason = !parsed.success
          ? "unexpected response shape"
          : refusal
            ? "refused"
            : (parsed.data.incomplete_details?.reason ?? "empty output");
        throw new AIError({
          kind: "invalid_response",
          provider: "openai",
          message: `OpenAI returned no usable output (${reason})`,
          retryable: false,
        });
      }

      let data: unknown;
      try {
        data = JSON.parse(output);
      } catch (cause) {
        throw new AIError({
          kind: "invalid_response",
          provider: "openai",
          message: "OpenAI returned malformed JSON",
          retryable: true,
          cause,
        });
      }
      const usage = parsed.data.usage;
      return {
        data,
        usage: usage
          ? {
              inputTokens: usage.input_tokens,
              outputTokens: usage.output_tokens,
              totalTokens: usage.total_tokens,
            }
          : undefined,
      };
    },
  };
}
