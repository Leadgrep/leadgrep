import type {
  AITokenUsage,
  IntentAssessment,
  JsonObject,
  MonitorRun,
  NormalizedPost,
  ProviderSearchResult,
} from "@leadgrep/types";
import {
  BooleanQuerySyntaxError,
  extractSearchTerms,
  parseBooleanQuery,
  type BooleanQueryNode,
} from "../domain/boolean-query";
import { addMinutes } from "../domain/monitor-schedule";
import { filterPosts } from "../domain/post-filter";
import { noopEventPublisher, type EventPublisher } from "../events/domain-events";
import { InvalidStateError } from "../errors";
import type { NewLead, Repositories, UnitOfWork } from "../interfaces/repositories";
import {
  noopLogger,
  systemClock,
  type Clock,
  type CredentialResolver,
  type AIResolver,
  type IntentScorer,
  type Logger,
  type ProviderLookup,
  type ProviderSearchJob,
  type ScoringContext,
} from "../interfaces/services";

export interface DiscoveryOptions {
  /** Max posts requested from a provider per run. Default 100. */
  maxPostsPerRun?: number;
  /** How far back the first run of a monitor looks. Default 72 hours. */
  initialLookbackHours?: number;
  /** Re-scan window before the last seen post, for providers that index late. Default 15 minutes. */
  overlapMinutes?: number;
  /** Posts per AI request. Default 10. */
  scoringBatchSize?: number;
  /** Scored posts below this (or categorised `irrelevant`) are not stored as leads. Default 3. */
  minLeadScore?: number;
}

export interface DiscoveryServiceDependencies {
  repositories: Pick<
    Repositories,
    "monitors" | "monitorRuns" | "projects" | "discoveryCursors" | "leads"
  >;
  unitOfWork: UnitOfWork;
  providers: ProviderLookup;
  credentials: CredentialResolver;
  /**
   * AI for each run's workspace (its own key, else the server's). Without one, matching posts are
   * stored unscored.
   */
  ai?: AIResolver;
  clock?: Clock;
  events?: EventPublisher;
  logger?: Logger;
  options?: DiscoveryOptions;
}

export type ProviderSearchOutcome =
  | {
      status: "skipped";
      reason: "run_not_found" | "run_already_finished" | "monitor_not_found" | "project_not_found";
    }
  | { status: "succeeded"; postsFetched: number; postsFiltered: number; leadsCreated: number }
  | { status: "failed"; message: string };

/** Run-history message for runs whose job died without finishing (see `abandonRun`). */
export const ABANDONED_RUN_MESSAGE =
  "The search was interrupted (the worker stopped or the job timed out). It will run again at the next scheduled time.";

/** A failure that retrying cannot fix; its message is shown in run history. */
class PermanentDiscoveryError extends Error {
  override readonly name = "DiscoveryError";
  readonly retryable = false;
}

/** Errors that will fail the same way on retry (bad credentials, invalid query, …). */
function isPermanent(error: unknown): boolean {
  if (error instanceof BooleanQuerySyntaxError) return true;
  return (error as { retryable?: unknown } | null)?.retryable === false;
}

/** Messages shown in run history. Only errors produced by LeadGrep adapters are passed through. */
function userFacingMessage(error: unknown, providerName: string): string {
  if (error instanceof BooleanQuerySyntaxError) return `Invalid boolean query: ${error.message}`;
  if (error instanceof PermanentDiscoveryError) return error.message;
  if (error instanceof Error && (error.name === "ProviderError" || error.name === "AIError")) {
    return error.message;
  }
  return `Unexpected error while searching ${providerName}. See the worker logs for details.`;
}

function addUsage(total: AITokenUsage | undefined, usage: AITokenUsage | undefined) {
  if (!usage) return total;
  return {
    inputTokens: (total?.inputTokens ?? 0) + usage.inputTokens,
    outputTokens: (total?.outputTokens ?? 0) + usage.outputTokens,
    totalTokens: (total?.totalTokens ?? 0) + usage.totalTokens,
  };
}

function latestPublished(result: ProviderSearchResult, previous: Date | null): Date | null {
  let latest = previous;
  const candidates = [result.latestPublishedAt, ...result.posts.map((post) => post.publishedAt)];
  for (const date of candidates) {
    if (date && (!latest || date.getTime() > latest.getTime())) latest = date;
  }
  return latest;
}

/**
 * The discovery pipeline for one (monitor run, provider):
 * fetch → tidy & filter (exclusions, boolean query, in-batch duplicates) → skip known leads →
 * AI intent scoring → store leads, advance the cursor and complete the run in one transaction.
 *
 * Retry semantics: transient errors are re-thrown so the queue retries the whole step (nothing is
 * stored until the end, and lead inserts are idempotent). Permanent errors — or the last attempt —
 * mark the run failed and resolve with `status: "failed"`.
 */
export function createDiscoveryService(deps: DiscoveryServiceDependencies) {
  const { monitors, monitorRuns, projects, discoveryCursors, leads } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const events = deps.events ?? noopEventPublisher;
  const logger = deps.logger ?? noopLogger;
  const options = {
    maxPostsPerRun: deps.options?.maxPostsPerRun ?? 100,
    initialLookbackHours: deps.options?.initialLookbackHours ?? 72,
    overlapMinutes: deps.options?.overlapMinutes ?? 15,
    scoringBatchSize: deps.options?.scoringBatchSize ?? 10,
    minLeadScore: deps.options?.minLeadScore ?? 3,
  };

  async function score(
    scorer: IntentScorer | undefined,
    context: ScoringContext,
    posts: NormalizedPost[],
  ) {
    const assessments = new Map<string, IntentAssessment>();
    let usage: AITokenUsage | undefined;
    if (!scorer) return { assessments, usage };
    for (let index = 0; index < posts.length; index += options.scoringBatchSize) {
      const batch = posts.slice(index, index + options.scoringBatchSize);
      const result = await scorer.scorePosts(context, batch);
      usage = addUsage(usage, result.usage);
      const wanted = new Set(batch.map((post) => post.externalId));
      for (const assessment of result.assessments) {
        // Ignore anything the model returns for posts outside this batch.
        if (wanted.has(assessment.externalId)) assessments.set(assessment.externalId, assessment);
      }
    }
    return { assessments, usage };
  }

  /** A stored key that cannot be used (e.g. undecryptable) fails the run with a clear message. */
  async function resolveAI(workspaceId: string) {
    try {
      return await deps.ai?.resolve(workspaceId);
    } catch (error) {
      if (error instanceof InvalidStateError) throw new PermanentDiscoveryError(error.message);
      throw error;
    }
  }

  async function finish(run: MonitorRun, status: "succeeded" | "failed", leadsCreated = 0) {
    await events.publish({
      type: "monitor_run.finished",
      workspaceId: run.workspaceId,
      monitorId: run.monitorId,
      runId: run.id,
      provider: run.provider,
      status,
      leadsCreated,
      occurredAt: clock.now(),
    });
  }

  return {
    /**
     * Marks a run failed when its job ended without `runProviderSearch` finishing it: the worker
     * crashed or was killed mid-search, or the job stalled too often. Without this the run would
     * stay "running" until the stale-run cleanup. Returns whether the run was changed.
     */
    async abandonRun(
      job: Pick<ProviderSearchJob, "workspaceId" | "runId">,
      message = ABANDONED_RUN_MESSAGE,
    ): Promise<boolean> {
      const run = await monitorRuns.findById(job.workspaceId, job.runId);
      if (!run || run.status === "succeeded" || run.status === "failed") return false;
      await monitorRuns.update(job.workspaceId, run.id, {
        status: "failed",
        completedAt: clock.now(),
        errorMessage: message,
      });
      logger.warn({ runId: run.id, provider: run.provider }, "Abandoned interrupted run");
      await finish(run, "failed");
      return true;
    },

    async runProviderSearch(
      job: ProviderSearchJob,
      context: { finalAttempt: boolean } = { finalAttempt: true },
    ): Promise<ProviderSearchOutcome> {
      const run = await monitorRuns.findById(job.workspaceId, job.runId);
      if (!run) return { status: "skipped", reason: "run_not_found" };
      if (run.status === "succeeded" || run.status === "failed") {
        return { status: "skipped", reason: "run_already_finished" };
      }
      const monitor = await monitors.findById(job.workspaceId, job.monitorId);
      if (!monitor) return { status: "skipped", reason: "monitor_not_found" };
      const project = await projects.findById(job.workspaceId, monitor.projectId);
      if (!project) return { status: "skipped", reason: "project_not_found" };

      const provider = deps.providers.find(run.provider);
      const providerName = provider?.displayName ?? run.provider;
      await monitorRuns.update(job.workspaceId, run.id, { status: "running", errorMessage: null });

      try {
        if (!provider) {
          throw new PermanentDiscoveryError(
            `Provider "${run.provider}" is not available in this installation`,
          );
        }
        const credentials = await deps.credentials.resolve(job.workspaceId, provider.id);
        if (provider.requiresCredentials && !credentials?.apiKey) {
          throw new PermanentDiscoveryError(
            `${provider.displayName} is not configured. Add credentials in provider settings.`,
          );
        }

        const query: BooleanQueryNode | undefined = monitor.booleanQuery?.trim()
          ? parseBooleanQuery(monitor.booleanQuery)
          : undefined;
        const keywords = [
          ...new Set([...monitor.keywords, ...(query ? extractSearchTerms(query) : [])]),
        ];
        const excludedKeywords = [
          ...new Set([...monitor.excludedKeywords, ...project.excludedKeywords]),
        ];

        const now = clock.now();
        const cursor = await discoveryCursors.get(monitor.id, provider.id);
        const backfillDays = job.backfillDays;
        const since = backfillDays
          ? addMinutes(now, -backfillDays * 24 * 60)
          : cursor?.lastSeenAt
            ? addMinutes(cursor.lastSeenAt, -options.overlapMinutes)
            : addMinutes(now, -options.initialLookbackHours * 60);

        const result = await provider.searchPosts({
          keywords,
          booleanQuery: monitor.booleanQuery ?? undefined,
          excludedKeywords,
          since,
          ...(backfillDays ? { mode: "backfill" as const } : {}),
          cursor: cursor?.cursor ?? undefined,
          limit: options.maxPostsPerRun,
          credentials,
        });

        const filtered = filterPosts(result.posts, {
          excludedKeywords,
          booleanQuery: query,
          keywords: monitor.keywords,
          matchKeywords: monitor.matchKeywords,
        });
        const known = await leads.findExistingExternalIds(
          project.id,
          provider.id,
          filtered.accepted.map((post) => post.externalId),
        );
        const fresh = filtered.accepted.filter((post) => !known.has(post.externalId));

        const ai = await resolveAI(job.workspaceId);
        const { assessments, usage } = await score(ai?.scorer, project, fresh);
        let lowIntent = 0;
        const newLeads: NewLead[] = [];
        for (const post of fresh) {
          const assessment = assessments.get(post.externalId);
          if (
            assessment &&
            (assessment.intentCategory === "irrelevant" ||
              assessment.intentScore < options.minLeadScore)
          ) {
            lowIntent += 1;
            continue;
          }
          newLeads.push({
            workspaceId: job.workspaceId,
            projectId: project.id,
            monitorId: monitor.id,
            monitorRunId: run.id,
            provider: provider.id,
            externalId: post.externalId,
            sourceUrl: post.sourceUrl,
            authorName: post.authorName ?? null,
            authorHandle: post.authorHandle ?? null,
            authorProfileUrl: post.authorProfileUrl ?? null,
            title: post.title ?? null,
            content: post.content,
            publishedAt: post.publishedAt ?? null,
            intentScore: assessment?.intentScore ?? null,
            intentCategory: assessment?.intentCategory ?? null,
            intentReason: assessment?.intentReason ?? null,
            painPointSummary: assessment?.painPointSummary ?? null,
            buyingSignals: assessment?.buyingSignals ?? [],
            relevanceSummary: assessment?.relevanceSummary ?? null,
            metadata: post.metadata ?? {},
          });
        }

        const postsFiltered = filtered.rejected.length + lowIntent;
        const metadata: JsonObject = {
          since: since.toISOString(),
          ...(backfillDays ? { backfillDays } : {}),
          alreadyKnown: known.size,
          rejected: {
            excludedKeyword: filtered.rejected.filter((r) => r.reason === "excluded_keyword")
              .length,
            queryMismatch: filtered.rejected.filter((r) => r.reason === "query_mismatch").length,
            emptyOrDuplicate: filtered.rejected.filter(
              (r) => r.reason === "empty" || r.reason === "duplicate",
            ).length,
            lowIntent,
          },
          scored: Boolean(ai),
          ...(ai ? { ai: { provider: ai.provider, model: ai.model, keySource: ai.source } } : {}),
          ...(usage ? { aiUsage: { ...usage } } : {}),
        };

        const inserted = await deps.unitOfWork.transaction(async (repos) => {
          const created = await repos.leads.insertMany(newLeads);
          // History starts with discovery. Only leads actually inserted are returned (known posts
          // are skipped by the insert), so each new lead gets exactly one "created" event.
          await repos.leadEvents.recordMany(
            created.map((lead) => ({
              leadId: lead.id,
              workspaceId: job.workspaceId,
              actorUserId: null,
              eventType: "created" as const,
              metadata: {
                monitorId: monitor.id,
                runId: run.id,
                provider: provider.id,
                intentScore: lead.intentScore,
                ...(backfillDays ? { backfillDays } : {}),
              },
            })),
          );
          await repos.discoveryCursors.upsert(monitor.id, provider.id, {
            // A backfill replaces the cursor only with new state (e.g. pages it saw).
            cursor: backfillDays
              ? (result.nextCursor ?? cursor?.cursor ?? null)
              : (result.nextCursor ?? null),
            lastSeenAt: latestPublished(result, cursor?.lastSeenAt ?? since),
          });
          await repos.monitorRuns.update(job.workspaceId, run.id, {
            status: "succeeded",
            completedAt: clock.now(),
            postsFetched: result.posts.length,
            postsFiltered,
            leadsCreated: created.length,
            errorMessage: null,
            metadata,
          });
          return created;
        });

        if (inserted.length > 0) {
          const scores = inserted.flatMap((lead) =>
            lead.intentScore === null ? [] : [lead.intentScore],
          );
          await events.publish({
            type: "leads.discovered",
            workspaceId: job.workspaceId,
            projectId: project.id,
            monitorId: monitor.id,
            provider: provider.id,
            leadIds: inserted.map((lead) => lead.id),
            topScore: scores.length > 0 ? Math.max(...scores) : null,
            occurredAt: clock.now(),
          });
        }
        await finish(run, "succeeded", inserted.length);
        logger.info(
          {
            runId: run.id,
            provider: provider.id,
            postsFetched: result.posts.length,
            postsFiltered,
            leadsCreated: inserted.length,
          },
          "Provider search finished",
        );
        return {
          status: "succeeded",
          postsFetched: result.posts.length,
          postsFiltered,
          leadsCreated: inserted.length,
        };
      } catch (error) {
        if (!context.finalAttempt && !isPermanent(error)) {
          logger.warn(
            { runId: run.id, provider: run.provider, err: error },
            "Provider search failed, will retry",
          );
          throw error;
        }
        const message = userFacingMessage(error, providerName);
        logger.error(
          { runId: run.id, provider: run.provider, err: error },
          "Provider search failed",
        );
        await monitorRuns.update(job.workspaceId, run.id, {
          status: "failed",
          completedAt: clock.now(),
          errorMessage: message,
        });
        await finish(run, "failed");
        return { status: "failed", message };
      }
    },
  };
}

export type DiscoveryService = ReturnType<typeof createDiscoveryService>;
