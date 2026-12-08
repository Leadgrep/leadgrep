import type { CredentialAccount } from "@leadgrep/types";
import type { ProviderMetadata } from "../contracts/provider";
import { isProviderError } from "../errors/provider-errors";
import {
  checkSocialCrawlKey,
  SOCIALCRAWL_ACCOUNT_ID,
  SOCIALCRAWL_HOMEPAGE,
  SOCIALCRAWL_NAME,
  socialCrawlHttp,
  type SocialCrawlHttpOptions,
} from "./client";

/** A shared account plus what the settings page shows about it. */
export interface LeadGrepCredentialAccount extends CredentialAccount {
  readonly metadata: Pick<
    ProviderMetadata,
    "description" | "homepageUrl" | "credentialFields" | "setupInstructions" | "notes"
  >;
}

/**
 * SocialCrawl as one key for every paid source: saved once, it is used by each provider that names
 * it as its `credentialAccount` (LinkedIn, X, Reddit, Threads, Bluesky, Quora, Stack Overflow)
 * unless that provider has a key of its own.
 */
export function createSocialCrawlAccount(
  options: Pick<SocialCrawlHttpOptions, "fetch" | "timeoutMs"> = {},
): LeadGrepCredentialAccount {
  return {
    id: SOCIALCRAWL_ACCOUNT_ID,
    displayName: SOCIALCRAWL_NAME,
    metadata: {
      description:
        "One key for every paid source: LinkedIn, X, Reddit, Threads, Bluesky, Quora and Stack Overflow.",
      homepageUrl: SOCIALCRAWL_HOMEPAGE,
      credentialFields: [{ key: "apiKey", label: "SocialCrawl API key" }],
      setupInstructions: [
        "Create a key at socialcrawl.dev (100 free credits, no card; packs from £15 for 2,500 credits, which never expire).",
        "Paste it here once; or set SOCIALCRAWL_API_TOKEN on the server for every workspace.",
      ],
      notes: [
        "Paid per call: most searches cost 1 credit, LinkedIn 5 per page, Quora 5 per keyword. Each source lists its cost below.",
        "A source with a standalone key saved (X through TwexAPI, Reddit through redditapis.com) uses that key instead.",
      ],
    },
    async validateCredentials(credentials) {
      const apiKey = credentials.apiKey?.trim();
      if (!apiKey) return { valid: false, message: "Add a SocialCrawl API key" };
      try {
        await checkSocialCrawlKey(socialCrawlHttp(SOCIALCRAWL_ACCOUNT_ID, apiKey, options));
        return { valid: true };
      } catch (error) {
        if (isProviderError(error) && error.kind === "authentication") {
          return { valid: false, message: error.message };
        }
        throw error;
      }
    },
  };
}
