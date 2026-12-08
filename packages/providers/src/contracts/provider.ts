import type { ProviderId, SocialProvider } from "@leadgrep/types";

export type {
  NormalizedPost,
  ProviderCapabilities,
  ProviderCredentials,
  ProviderId,
  ProviderSearchRequest,
  ProviderSearchResult,
  ProviderValidationResult,
  SocialProvider,
} from "@leadgrep/types";

/**
 * How mature an adapter is:
 * - `stable`: official API, verified against live data
 * - `beta`: implemented to the provider's documented API, limited live validation
 * - `experimental`: depends on a third-party service whose API may change
 */
export type ProviderAvailability = "stable" | "beta" | "experimental";

/** A secret the user enters in provider settings. Stored encrypted. */
export interface ProviderCredentialField {
  key: "apiKey" | "apiSecret";
  label: string;
  description?: string;
}

/** A non-secret setting (e.g. Apify actor id, Reddit user agent, which search service to use). */
export interface ProviderConfigField {
  key: string;
  label: string;
  required: boolean;
  description?: string;
  placeholder?: string;
  /** Used when nothing is stored yet. */
  defaultValue?: string;
  /** When set, the value must be one of these (shown as a dropdown). */
  options?: { value: string; label: string }[];
}

/** Display and setup information shown on the provider settings page. */
export interface ProviderMetadata {
  description: string;
  availability: ProviderAvailability;
  homepageUrl?: string;
  docsUrl?: string;
  credentialFields: ProviderCredentialField[];
  configFields: ProviderConfigField[];
  /** Short setup steps, rendered as a list. */
  setupInstructions: string[];
  /**
   * For providers that use a shared account key (e.g. SocialCrawl): how to set up a standalone
   * service instead, shown in a collapsed section next to the key form.
   */
  standaloneSetup?: string[];
  /** Important caveats (costs, terms of service, required third-party accounts). */
  notes?: string[];
}

/** A source provider adapter plus the metadata the UI needs. */
export interface LeadGrepProvider extends SocialProvider {
  readonly metadata: ProviderMetadata;
}

export type { ProviderId as LeadGrepProviderId };
