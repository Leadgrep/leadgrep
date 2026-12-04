# @leadgrep/auth

Self-hosted authentication (Better Auth, email/password, PostgreSQL sessions) and role-based workspace authorization.

Callers depend on the `SessionProvider` and `MembershipLookup` interfaces, so another distribution can plug in a different identity or tenancy implementation.

## Usage

```ts
import {
  createAuth,
  createSessionProvider,
  createDatabaseMembershipLookup,
  requireWorkspacePermission,
} from "@leadgrep/auth";

const auth = createAuth({ db, secret: env.AUTH_SECRET, baseURL: env.APP_URL });
const session = await createSessionProvider(auth).getSession(request.headers);
await requireWorkspacePermission(createDatabaseMembershipLookup(db), {
  userId: session.user.id,
  workspaceId,
  permission: "monitors:write",
});
```

## Rules

- Public API is exported only from `src/index.ts` and compiled to `dist/`.
- Must not import Next.js, React, or anything from `apps/*`.
- `pnpm test` runs unit tests; `pnpm test:integration` runs `*.integration.test.ts` against Docker services.
