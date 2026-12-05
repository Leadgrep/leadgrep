import type { Id, LeadStatus, MonitorRunStatus, ProviderId } from "@leadgrep/types";

/*
 * Domain events emitted by core use cases. The open-source app may ignore them; other
 * distributions subscribe (notifications, CRM sync, metering) without changing core.
 */

export interface LeadsDiscoveredEvent {
  type: "leads.discovered";
  workspaceId: Id;
  projectId: Id;
  monitorId: Id;
  provider: ProviderId;
  leadIds: Id[];
  /** Highest intent score among the new leads, if scored. */
  topScore: number | null;
  occurredAt: Date;
}

export interface LeadStatusChangedEvent {
  type: "lead.status_changed";
  workspaceId: Id;
  leadId: Id;
  actorUserId: Id | null;
  from: LeadStatus;
  to: LeadStatus;
  occurredAt: Date;
}

export interface LeadReplyGeneratedEvent {
  type: "lead.reply_generated";
  workspaceId: Id;
  leadId: Id;
  actorUserId: Id | null;
  model: string;
  occurredAt: Date;
}

export interface MonitorRunFinishedEvent {
  type: "monitor_run.finished";
  workspaceId: Id;
  monitorId: Id;
  runId: Id;
  provider: ProviderId;
  status: MonitorRunStatus;
  leadsCreated: number;
  occurredAt: Date;
}

export type DomainEvent =
  LeadsDiscoveredEvent | LeadStatusChangedEvent | LeadReplyGeneratedEvent | MonitorRunFinishedEvent;

export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

/** Default publisher: events are dropped. */
export const noopEventPublisher: EventPublisher = { publish: async () => undefined };

/**
 * Fans events out to several publishers. A failing subscriber is reported via `onError`
 * and never breaks the use case or other subscribers.
 */
export function createCompositeEventPublisher(
  publishers: EventPublisher[],
  onError: (error: unknown, event: DomainEvent) => void = () => undefined,
): EventPublisher {
  return {
    async publish(event) {
      const results = await Promise.allSettled(
        publishers.map((publisher) => publisher.publish(event)),
      );
      for (const result of results) {
        if (result.status === "rejected") onError(result.reason, event);
      }
    },
  };
}
