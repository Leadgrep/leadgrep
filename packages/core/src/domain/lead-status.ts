import { LEAD_STATUSES, type LeadStatus } from "@leadgrep/types";

/**
 * Lead statuses form a flexible sales pipeline:
 * new → contacted → replied → qualified → won, with `dismissed` reachable from anywhere.
 *
 * Users may move a lead to any other status (to skip steps or undo mistakes, e.g. restoring a
 * dismissed lead). Setting the current status again is a no-op and records no event.
 */
export function isLeadStatusChange(from: LeadStatus, to: LeadStatus): boolean {
  return from !== to;
}

export function isLeadStatus(value: string): value is LeadStatus {
  return (LEAD_STATUSES as readonly string[]).includes(value);
}

/** Statuses that mean the lead is still being worked (used for "open leads" views). */
export const OPEN_LEAD_STATUSES: readonly LeadStatus[] = [
  "new",
  "contacted",
  "replied",
  "qualified",
];
