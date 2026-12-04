import { z } from "zod";
import { parseWith, urlWithProtocol, type EnvSource } from "./shared";

/**
 * Browser-safe environment. Only NEXT_PUBLIC_* values belong here.
 *
 * Next.js inlines NEXT_PUBLIC_* variables only when they are referenced literally, so the
 * web app must pass them explicitly:
 *   parseClientEnv({ NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL })
 */
export const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: urlWithProtocol(/^https?$/, "must be an http(s) URL"),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function parseClientEnv(source: EnvSource): ClientEnv {
  return parseWith(clientEnvSchema, source, "client");
}
