# @leadgrep/providers

Source provider contracts, registry, errors and HTTP helper. Provider adapters (Hacker News, Reddit, X,
LinkedIn, Firecrawl, mock) are added in later phases.

- `LeadGrepProvider`: the `SocialProvider` contract plus UI metadata (credential/config fields, setup steps).
- `ProviderRegistry`: `register` / `replace` / `get` / `find` / `list`; implements the core `ProviderLookup` port.
  Other distributions can register additional or replacement adapters.
- `ProviderError` + `providerErrors.*`: typed `authentication`, `rate_limited`, `unavailable`,
  `invalid_request`, `not_configured` and `not_found` errors with `retryable` / `retryAfterMs`.
- `fetchJson`: timeout, abort support and status mapping to `ProviderError` without echoing response bodies.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
