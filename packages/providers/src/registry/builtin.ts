import { createHackerNewsProvider } from "../adapters/hackernews";
import { createLinkedInProvider } from "../adapters/linkedin/provider";
import { createMockProvider } from "../adapters/mock";
import { createRedditProvider } from "../adapters/reddit/provider";
import { SOCIALCRAWL_SOURCES } from "../adapters/socialcrawl-sources";
import { createXProvider } from "../adapters/x/provider";
import { createSocialCrawlAccount } from "../socialcrawl/account";
import { createSocialCrawlSourceProvider } from "../socialcrawl/source";
import { ProviderRegistry } from "./provider-registry";

export interface BuiltinProviderOptions {
  /** Registers the labelled mock provider. Development and tests only. */
  enableMock?: boolean;
  fetch?: typeof fetch;
}

/** The providers shipped with the open-source distribution, and the SocialCrawl account. */
export function createBuiltinProviderRegistry(
  options: BuiltinProviderOptions = {},
): ProviderRegistry {
  const registry = new ProviderRegistry()
    .registerAccount(createSocialCrawlAccount({ fetch: options.fetch }))
    .register(createHackerNewsProvider({ fetch: options.fetch }))
    .register(createLinkedInProvider({ fetch: options.fetch }))
    .register(createRedditProvider({ fetch: options.fetch }))
    .register(createXProvider({ fetch: options.fetch }));
  for (const source of SOCIALCRAWL_SOURCES) {
    registry.register(createSocialCrawlSourceProvider(source, { fetch: options.fetch }));
  }
  if (options.enableMock) registry.register(createMockProvider());
  return registry;
}
