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
  }): Promise<{ data: unknown; usage?: AITokenUsage }>;
}
