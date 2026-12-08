import type { LeadGrepProvider } from "../contracts/provider";
import { providerErrors } from "../errors/provider-errors";
import type { LeadGrepCredentialAccount } from "../socialcrawl/account";

/**
 * Holds the source providers available to a deployment. Other distributions register additional
 * or replacement adapters (e.g. managed-credential variants) through the same API.
 */
export class ProviderRegistry {
  readonly #providers = new Map<string, LeadGrepProvider>();
  readonly #accounts = new Map<string, LeadGrepCredentialAccount>();

  /** @throws Error if a provider with the same id is already registered (use `replace`). */
  register(provider: LeadGrepProvider): this {
    if (this.#accounts.has(provider.id)) {
      throw new Error(`"${provider.id}" is already an account id`);
    }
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

  /**
   * Registers or replaces a shared account (one key for several providers). Its id is stored like
   * a provider id, so it must not be one.
   */
  registerAccount(account: LeadGrepCredentialAccount): this {
    if (this.#providers.has(account.id)) {
      throw new Error(`"${account.id}" is already a provider id`);
    }
    this.#accounts.set(account.id, account);
    return this;
  }

  findAccount(accountId: string): LeadGrepCredentialAccount | undefined {
    return this.#accounts.get(accountId);
  }

  /** Accounts in registration order. */
  listAccounts(): LeadGrepCredentialAccount[] {
    return [...this.#accounts.values()];
  }
}
