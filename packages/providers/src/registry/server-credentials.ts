import type { ProviderCredentials, ProviderId } from "../contracts/provider";

/** Deployment-wide provider settings, as in `.env` (a subset of `@leadgrep/env`'s schema). */
export interface ProviderEnvironment {
  TWITTER_API_PROVIDER?: "twitterapi" | "socialdata";
  TWITTER_API_KEY?: string;
}

/**
 * Provider credentials set for the whole installation in the environment. Workspaces' own stored
 * credentials take precedence (see core's `createCredentialResolver`).
 */
export function createServerProviderCredentials(
  env: ProviderEnvironment,
): (providerId: ProviderId) => ProviderCredentials | undefined {
  const twitterKey = env.TWITTER_API_KEY?.trim();
  // Only twitterapi.io is implemented; a socialdata key is not sent to twitterapi.io.
  const x =
    twitterKey && (env.TWITTER_API_PROVIDER ?? "twitterapi") === "twitterapi"
      ? { apiKey: twitterKey }
      : undefined;
  return (providerId) => (providerId === "x" ? x : undefined);
}
