import { createHackerNewsProvider } from "../adapters/hackernews";
import { createMockProvider } from "../adapters/mock";
import { createXProvider } from "../adapters/x-twitterapi";
import { ProviderRegistry } from "./provider-registry";

export interface BuiltinProviderOptions {
  /** Registers the labelled mock provider. Development and tests only. */
  enableMock?: boolean;
  fetch?: typeof fetch;
}

/** The providers shipped with the open-source distribution. */
export function createBuiltinProviderRegistry(
  options: BuiltinProviderOptions = {},
): ProviderRegistry {
  const registry = new ProviderRegistry()
    .register(createHackerNewsProvider({ fetch: options.fetch }))
    .register(createXProvider({ fetch: options.fetch }));
  if (options.enableMock) registry.register(createMockProvider());
  return registry;
}
