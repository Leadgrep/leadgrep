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
