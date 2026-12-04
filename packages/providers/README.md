# @leadgrep/providers

Source provider contracts, registry, errors, HTTP helper and adapters.

| Provider     | Status | Notes                                                                                             |
| ------------ | ------ | ------------------------------------------------------------------------------------------------- |
| `hackernews` | stable | Public Algolia HN Search API, no key. Phrase search per keyword, no typo tolerance, URLs ignored. |
| `mock`       | dev    | Fake posts labelled `[MOCK DATA]`, example.com links. Only with `ENABLE_MOCK_PROVIDER=true`.      |

Reddit, X, LinkedIn (Apify) and Firecrawl adapters come in a later phase.
`createBuiltinProviderRegistry({ enableMock })` returns the registry the worker uses.

- `LeadGrepProvider`: the `SocialProvider` contract plus UI metadata (credential/config fields, setup steps).
- `ProviderRegistry`: `register` / `replace` / `get` / `find` / `list`; implements the core `ProviderLookup` port.
  Other distributions can register additional or replacement adapters.
- `ProviderError` + `providerErrors.*`: typed `authentication`, `rate_limited`, `unavailable`,
  `invalid_request`, `not_configured` and `not_found` errors with `retryable` / `retryAfterMs`.
- `fetchJson`: timeout, abort support and status mapping to `ProviderError` without echoing response bodies.

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
