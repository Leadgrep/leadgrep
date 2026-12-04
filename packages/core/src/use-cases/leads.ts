import type { Id, Lead, LeadEvent, LeadStatus, Page } from "@leadgrep/types";
import { leadListQuerySchema, leadStatusSchema, type LeadListQuery } from "@leadgrep/validation";
import { isLeadStatusChange } from "../domain/lead-status";
import { NotFoundError } from "../errors";
import { noopEventPublisher } from "../events/domain-events";
import { systemClock } from "../interfaces/services";
import type { CoreDependencies } from "./dependencies";

export function createLeadService(deps: CoreDependencies) {
  const { leads, leadEvents } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const events = deps.events ?? noopEventPublisher;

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
  };
}

export type LeadService = ReturnType<typeof createLeadService>;
