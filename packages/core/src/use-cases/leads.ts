import type { Id, Lead, LeadEvent, LeadStatus, Page } from "@leadgrep/types";
import { leadListQuerySchema, leadStatusSchema, type LeadListQuery } from "@leadgrep/validation";
import { isLeadStatusChange } from "../domain/lead-status";
import { InvalidStateError, NotFoundError } from "../errors";
import { noopEventPublisher } from "../events/domain-events";
import { noopLogger, systemClock, type AIResolver } from "../interfaces/services";
import type { CoreDependencies } from "./dependencies";

export interface LeadServiceDependencies extends CoreDependencies {
  /** AI for `generateReply`. Without it, or when it finds no key, drafting fails clearly. */
  ai?: AIResolver;
}

/** Shown when neither the workspace nor the server has an AI key. */
export const NO_AI_KEY_MESSAGE =
  "AI is not set up for this workspace. An admin can add an AI key in Settings.";

/** Title of the thread a comment belongs to, stored by providers that discover comments. */
function threadTitle(lead: Lead): string | null {
  const value = lead.metadata.storyTitle;
  return typeof value === "string" && value ? value : null;
}

export function createLeadService(deps: LeadServiceDependencies) {
  const { leads, leadEvents, projects } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const events = deps.events ?? noopEventPublisher;
  const logger = deps.logger ?? noopLogger;

  async function requireLead(workspaceId: Id, leadId: Id): Promise<Lead> {
    const lead = await leads.findById(workspaceId, leadId);
    if (!lead) throw new NotFoundError("Lead");
    return lead;
  }

  return {
    /** Filtered, sorted, paginated lead inbox. Accepts raw query values (strings from the URL). */
    getLeadInbox(
      workspaceId: Id,
      query: Partial<LeadListQuery> | Record<string, unknown>,
    ): Promise<Page<Lead>> {
      const q = leadListQuerySchema.parse(query);
      return leads.list(
        workspaceId,
        {
          search: q.search || undefined,
          providers: q.providers.length > 0 ? q.providers : undefined,
          statuses: q.statuses.length > 0 ? q.statuses : undefined,
          projectId: q.projectId,
          monitorId: q.monitorId,
          runId: q.runId,
          minScore: q.minScore,
          maxScore: q.maxScore,
        },
        q.sort,
        { page: q.page, pageSize: q.pageSize },
      );
    },

    getLead: requireLead,

    async getLeadHistory(workspaceId: Id, leadId: Id): Promise<LeadEvent[]> {
      await requireLead(workspaceId, leadId);
      return leadEvents.listForLead(workspaceId, leadId);
    },

    /**
     * Changes the pipeline status and records a `status_changed` event in the same transaction.
     * Setting the current status again returns the lead unchanged.
     */
    async updateLeadStatus(
      workspaceId: Id,
      leadId: Id,
      status: LeadStatus,
      actorUserId: Id | null,
    ): Promise<Lead> {
      const to = leadStatusSchema.parse(status);

      const result = await deps.unitOfWork.transaction(async (repos) => {
        const lead = await repos.leads.findById(workspaceId, leadId);
        if (!lead) throw new NotFoundError("Lead");
        if (!isLeadStatusChange(lead.status, to)) return { lead, from: null };

        const updated = await repos.leads.updateStatus(workspaceId, leadId, to);
        if (!updated) throw new NotFoundError("Lead");
        await repos.leadEvents.record({
          leadId,
          workspaceId,
          actorUserId,
          eventType: "status_changed",
          metadata: { from: lead.status, to },
        });
        return { lead: updated, from: lead.status };
      });

      if (result.from) {
        await events.publish({
          type: "lead.status_changed",
          workspaceId,
          leadId,
          actorUserId,
          from: result.from,
          to,
          occurredAt: clock.now(),
        });
      }
      return result.lead;
    },

    /**
     * Whether the workspace or the server has an AI key for `generateReply`. A stored key that is
     * unusable still counts: drafting then fails with a message that explains how to fix it.
     */
    async canGenerateReplies(workspaceId: Id): Promise<boolean> {
      try {
        return Boolean(await deps.ai?.resolve(workspaceId));
      } catch (error) {
        if (error instanceof InvalidStateError) return true;
        throw error;
      }
    },

    /**
     * Drafts a reply with AI from the lead and its project, stores it as the lead's suggested reply
     * (replacing an earlier draft) and records a `reply_generated` event. Nothing is posted anywhere:
     * the user copies, edits and posts the reply themselves. AI provider errors propagate.
     */
    async generateReply(workspaceId: Id, leadId: Id, actorUserId: Id | null): Promise<Lead> {
      const lead = await requireLead(workspaceId, leadId);
      const ai = await deps.ai?.resolve(workspaceId);
      if (!ai) throw new InvalidStateError(NO_AI_KEY_MESSAGE);
      const project = await projects.findById(workspaceId, lead.projectId);
      if (!project) throw new NotFoundError("Project");

      const generated = await ai.replies.generateReply(project, {
        provider: lead.provider,
        title: lead.title ?? threadTitle(lead),
        content: lead.content,
        painPointSummary: lead.painPointSummary,
        relevanceSummary: lead.relevanceSummary,
      });
      logger.info(
        {
          workspaceId,
          leadId,
          model: generated.model,
          keySource: ai.source,
          usage: generated.usage,
        },
        "Reply drafted",
      );

      const updated = await deps.unitOfWork.transaction(async (repos) => {
        const saved = await repos.leads.setSuggestedReply(workspaceId, leadId, generated.reply);
        if (!saved) throw new NotFoundError("Lead");
        await repos.leadEvents.record({
          leadId,
          workspaceId,
          actorUserId,
          eventType: "reply_generated",
          metadata: { model: generated.model, keySource: ai.source },
        });
        return saved;
      });

      await events.publish({
        type: "lead.reply_generated",
        workspaceId,
        leadId,
        actorUserId,
        model: generated.model,
        occurredAt: clock.now(),
      });
      return updated;
    },
  };
}

export type LeadService = ReturnType<typeof createLeadService>;
