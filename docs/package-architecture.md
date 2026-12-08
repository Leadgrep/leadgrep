# Package architecture

LeadGrep ships two distributions from shared code:

- **This public repository (AGPL-3.0)**: the complete self-hosted product.
- **`leadgrep-cloud` (private, future)**: a hosted SaaS that _consumes_ the public `@leadgrep/*`
  packages and adds billing, managed credentials, notifications, CRM, tenancy and enterprise features.

Nothing private lives here; there is no `/ee` directory.

## Package contract

Every reusable package (`packages/*`, except `config`):

- is ESM (`"type": "module"`) and compiled by **tsdown** to `dist/index.js` + `dist/index.d.ts`;
- exposes its public API only through `exports["."]`, built from `src/index.ts`;
- ships only `dist/` (`"files": ["dist"]`), so it can be published to a registry or consumed from a Git tag;
- must not import Next.js, React or anything in `apps/` (enforced by the `library` ESLint preset);
- depends on sibling packages via `workspace:*` (rewritten to real versions on publish);
- has its own `tsconfig.json`, ESLint config, Vitest tests and README.

Because consumers resolve compiled `dist/` output through `exports`, never source paths, the
cloud repository can pin package versions without any change to this repository.

## Dependency layering

```text
types            (no @leadgrep dependencies)
env              (standalone: zod only)
validation   → types
security     → types
ai           → types
providers    → types, security
core         → types, validation
database     → types, core        (implements core's repository ports)
queue        → types, core        (implements core's queue port)
auth         → types, database

apps/web    → ai, auth, core, database, env, providers, queue, security, types, validation
apps/worker → ai, core, database, env, providers, queue, security, types
```

Packages never depend on apps, and there are no cycles. `core` defines interfaces (repositories,
providers, AI clients, queues) that other packages implement and apps wire together, so the
cloud repository can inject its own implementations (e.g. managed providers) through the same interfaces.

## How `leadgrep-cloud` will consume these packages

```ts
import { createDiscoveryService } from "@leadgrep/core";
import { ProviderRegistry } from "@leadgrep/providers";
```

Planned options: publish `@leadgrep/*` to npm (or a private registry), or install from Git tags.
Either way the cloud repository depends on versioned artifacts, not on this repository's source tree.
