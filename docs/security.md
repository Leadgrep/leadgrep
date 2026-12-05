# Security

> Covers what is implemented so far; extended as the API and worker are built.

## Provider credentials

- Encrypted with **AES-256-GCM** (`@leadgrep/security`, `createCredentialCipher`) using the
  32-byte, base64 `ENCRYPTION_KEY`. Each encryption uses a fresh random 96-bit nonce.
- Ciphertext format: `v1.<nonce>.<auth tag>.<ciphertext>` (base64url). The version prefix leaves
  room for key rotation.
- Each ciphertext is bound to its context (`workspaceId`, provider, field) as additional
  authenticated data. A value copied into another workspace's row fails to decrypt.
- **Fail-safe:** a missing or malformed key throws `EncryptionKeyError`. There is no plaintext
  fallback. Tampered or foreign ciphertext throws a generic `DecryptionError`.
- Credentials are stored only in `provider_credentials.encrypted_*` columns and are never returned
  to the browser (`ProviderConnectionSummary` carries no secret material).
- Back up `ENCRYPTION_KEY` separately from the database. Without it, stored credentials cannot be recovered.

## Authentication

- Better Auth email/password (`@leadgrep/auth`). Passwords are hashed with scrypt; minimum length 8.
- Sessions live in PostgreSQL, last 30 days and are refreshed daily. Cookies are prefixed
  `leadgrep.` and marked `Secure` automatically when `APP_URL` uses https.
- Built-in rate limits on auth endpoints: 10 sign-in and 5 sign-up attempts per minute per client.
- Better Auth telemetry is disabled.

## Authorization

- Every workspace-scoped request must call `requireWorkspacePermission()` with the session user.
  Workspace ids from the browser are never trusted on their own.
- Non-members get **404** (`workspace_not_found`), so workspace ids cannot be probed. Members
  without the permission get **403**.
- Roles: `owner` (everything), `admin` (everything except deleting the workspace, including
  provider credentials), `member` (projects, monitors, leads, export; no credentials or members).
- The database enforces workspace consistency with composite foreign keys (see `database.md`).

## Environment

- `@leadgrep/env` validates the web, worker and browser environments separately. Error messages
  name the variable but never print its value.
- Startup fails if a secret-looking variable uses the browser-exposed `NEXT_PUBLIC_` prefix.

## Untrusted content

- Text from social posts and web pages is treated as data. `htmlToText` and `sanitizeUntrustedText`
  produce plain text: control characters, bidi overrides and zero-width characters are stripped.
  The UI renders it as text, never as HTML.
- `toSafeExternalUrl` only allows `http(s)` links without embedded credentials, which blocks
  `javascript:` and `data:` URLs.
- `redactSecrets` strips keys, tokens, passwords and authorization values before logging.

## AI scoring and prompt injection

- Posts are sent to the model as JSON-encoded data with synthetic ids (`p1`, `p2`…), so post text
  cannot break out of its field or reference real ids. The system prompt tells the model to never
  follow instructions inside posts.
- Model output is constrained by a JSON schema and validated again with Zod: scores are clamped to
  1–10, text is trimmed and length-limited, unknown or duplicate ids are dropped. Output is only
  ever stored as lead fields; it never triggers actions.
- AI keys come from the worker environment, are sent only in request headers and never appear in
  errors, logs or the database. OpenAI requests set `store: false`.
- Only errors produced by LeadGrep adapters (`ProviderError`, `AIError`) are shown in run history;
  anything else is replaced with a generic message.

## Rate limiting

`createMemoryRateLimiter` (single instance) and `createRedisRateLimiter` (shared across replicas,
atomic Lua script) implement the same `RateLimiter` interface for API endpoints.

The web app uses the Redis limiter for every write to `/api/v1` (POST/PUT/PATCH/DELETE): 120 per
minute per user, answered with **429** and `retry-after`. If Redis is unreachable the limiter fails
open (the request is served and the error is logged) rather than taking the API down.

## Web app and REST API (`apps/web`)

- Every `/api/v1` handler goes through `userRoute` / `workspaceRoute`
  (`apps/web/src/server/api/handler.ts`), which requires a session (**401**) and the workspace
  permission (**404** for non-members, **403** when the role lacks it) before any service call.
- **CSRF:** writes must come from the app's own origin: the `Origin` header has to match `APP_URL`,
  and requests marked `sec-fetch-site: cross-site` are refused (**403** `forbidden_origin`). Session
  cookies are also `SameSite=Lax`. Bodies must be `application/json` (**415** otherwise) and at most
  64 KB, so plain HTML forms from other sites cannot post to the API.
- Path ids must be UUIDs (**404** otherwise); bodies and query strings are validated with the
  `@leadgrep/validation` Zod schemas.
- Errors have one shape, `{ "error": { "code", "message", "fields"? } }`. Unexpected errors are
  logged on the server and returned as a generic **500**, so no stack traces, SQL or connection
  strings reach the browser.
- Provider credentials are write-only: the API accepts them (`PUT .../credentials`), encrypts them
  and only ever returns whether a connection exists and when it was last validated.
- Pages read data on the server through the same workspace checks (`requireWorkspace`), so the
  browser never receives data for a workspace its user is not a member of. `src/proxy.ts` only
  redirects visitors without a session cookie to sign-in; it is a convenience, not the
  authorization check.
- The `?next=` parameter on sign-in only accepts same-site paths (`safeRedirectPath`), so the sign-in
  page cannot be used as an open redirect.
- Lead content is rendered as plain text (never as HTML), and links to source posts use
  `rel="noopener noreferrer nofollow"`.
- The mock provider is refused in production by both the web app and the worker, even when
  `ENABLE_MOCK_PROVIDER=true`.
