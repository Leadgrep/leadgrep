import type { AIProviderId, AITokenUsage } from "@leadgrep/types";

/** Minimal provider-neutral interface: one prompt in, schema-constrained JSON out. */
export interface StructuredGenerationClient {
  readonly provider: AIProviderId;
  readonly model: string;
  generateJson(request: {
    system: string;
    user: string;
    schema: object;
    /** Identifier for the schema (OpenAI requires one). */
    schemaName: string;
    /**
     * Sampling temperature hint (default 0.2: consistent scoring). Gemini applies it; OpenAI's
     * reasoning models only accept their default, so the OpenAI client does not send it.
     */
    temperature?: number;
  }): Promise<{ data: unknown; usage?: AITokenUsage }>;
}
