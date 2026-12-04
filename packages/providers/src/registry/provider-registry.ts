import type { LeadGrepProvider } from "../contracts/provider";
import { providerErrors } from "../errors/provider-errors";

/**
 * Holds the source providers available to a deployment. Other distributions register additional
 * or replacement adapters (e.g. managed-credential variants) through the same API.
 */
export class ProviderRegistry {
  readonly #providers = new Map<string, LeadGrepProvider>();

  /** @throws Error if a provider with the same id is already registered (use `replace`). */
  register(provider: LeadGrepProvider): this {
    if (this.#providers.has(provider.id)) {
      throw new Error(`Provider "${provider.id}" is already registered`);
    }
    this.#providers.set(provider.id, provider);
    return this;
  }

  /** Registers or overrides a provider with the same id. */
  replace(provider: LeadGrepProvider): this {
    this.#providers.set(provider.id, provider);
    return this;
  }

  /** @throws ProviderError (`not_found`) for unknown ids. */
  get(providerId: string): LeadGrepProvider {
    const provider = this.#providers.get(providerId);
    if (!provider) throw providerErrors.notFound(providerId);
    return provider;
  }

  find(providerId: string): LeadGrepProvider | undefined {
    return this.#providers.get(providerId);
  }

  has(providerId: string): boolean {
    return this.#providers.has(providerId);
  }

  /** Providers in registration order. */
  list(): LeadGrepProvider[] {
    return [...this.#providers.values()];
  }
}
