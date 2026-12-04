# @leadgrep/security

AES-256-GCM credential encryption, untrusted-content sanitization, secret redaction for logs, and memory/Redis rate limiters.

See `docs/security.md` for the encryption format and guarantees.

## Usage

```ts
import { createCredentialCipher, credentialContext } from "@leadgrep/security";

const cipher = createCredentialCipher(env.ENCRYPTION_KEY); // throws if the key is invalid
const stored = cipher.encrypt(apiKey, credentialContext(workspaceId, "reddit", "apiKey"));
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
