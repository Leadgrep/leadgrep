import { z } from "zod";

const secret = z.string().trim().min(1, "Required").max(4096);

/** Body of POST /api/providers/:provider/connect. Secrets are encrypted before storage. */
export const connectProviderSchema = z.object({
  apiKey: secret,
  apiSecret: secret.optional(),
  /** Non-secret settings (e.g. Apify actor id, Reddit user agent). */
  configuration: z
    .record(z.string().max(64), z.union([z.string().max(500), z.number(), z.boolean()]))
    .refine((value) => Object.keys(value).length <= 20, "Too many configuration entries")
    .default({}),
});

/** What callers send (fields with defaults are optional). */
export type ConnectProviderInput = z.input<typeof connectProviderSchema>;
/** Validated, normalized result of parsing `ConnectProviderInput`. */
export type ConnectProviderData = z.output<typeof connectProviderSchema>;
