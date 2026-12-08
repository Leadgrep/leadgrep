# @leadgrep/core

Framework-agnostic business logic for LeadGrep. It defines **ports** (repository, provider, credential,
queue, AI, clock and logger interfaces) and **use-case services** built only on those ports. Database,
queue, provider and AI packages implement the ports; apps wire them together.

## Services

| Factory                           | Responsibilities                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `createWorkspaceService`          | create (unique slug from name, owner membership), get, update                                                                              |
| `createProjectService`            | CRUD, workspace-scoped                                                                                                                     |
| `createMonitorService`            | CRUD, pause / resume, run now (queued, de-duplicated), run history; validates project and platforms                                        |
| `createLeadService`               | inbox (filters, search, sort, pagination), lead history, status change + event (transactional), AI reply draft                             |
| `createStatisticsService`         | dashboard metrics; "today" in the user's time zone; zero-filled 1–10 score distribution                                                    |
| `createProviderCredentialService` | connect (encrypt, AAD-bound), validate, disconnect, list summaries for providers and shared accounts (SocialCrawl) — never returns secrets |
| `createCredentialResolver`        | server-side decryption: the provider's own key, else its shared account's, else the deployment's                                           |
| `createWorkspaceAIService`        | a workspace's own AI key: verify, store encrypted, remove; picks it over the server's key                                                  |
| `createSchedulingService`         | enqueue due monitors, dispatch one provider-search job per platform, backfills, fail stale runs                                            |
| `createDiscoveryService`          | one (run, provider) job: search, filter, skip known, AI scoring, store leads and cursor in one transaction                                 |

Every service takes explicit dependencies, so the same logic runs in the web app, the worker and other
distributions:

```ts
import { createLeadService } from "@leadgrep/core";
import { createRepositories, createUnitOfWork } from "@leadgrep/database";

const leads = createLeadService({
  repositories: createRepositories(db),
  unitOfWork: createUnitOfWork(db),
});
await leads.updateLeadStatus(workspaceId, leadId, "contacted", userId);
```

## Testing helpers

`@leadgrep/core/testing` provides in-memory repositories, an in-memory unit of work and a recording
`DiscoveryQueue` for unit tests. They are not production stores.

## Rules

- Public API is exported only from `src/index.ts` (and `src/testing/index.ts`) and compiled to `dist/`.
- Must not import Next.js, React, any database/queue library, or anything from `apps/*`.
- Every repository method that reads or changes workspace data takes the `workspaceId`.
