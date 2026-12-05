import { AI_PROVIDER_IDS } from "@leadgrep/types";
import { z } from "zod";

/** Model ids such as `gemini-3.8-flash` or `gpt-5.4-mini`; also used in a URL path. */
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Body of PUT /api/v1/workspaces/:id/ai. The key is verified, then stored encrypted. */
export const saveWorkspaceAISchema = z.object({
  provider: z.enum(AI_PROVIDER_IDS, { error: "Choose Gemini or OpenAI" }),
  apiKey: z.string().trim().min(8, "Enter the API key").max(512, "This key is too long"),
  /** Empty means the provider's default model. */
  model: z
    .string()
    .trim()
    .max(100, "At most 100 characters")
    .nullish()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || MODEL_ID.test(value), {
      error: "Use the model id, e.g. gemini-3.8-flash",
    }),
});

export type SaveWorkspaceAIInput = z.input<typeof saveWorkspaceAISchema>;
export type SaveWorkspaceAIData = z.output<typeof saveWorkspaceAISchema>;
