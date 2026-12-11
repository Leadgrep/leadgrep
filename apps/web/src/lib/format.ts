import type { IntentCategory, LeadStatus, MonitorRunStatus } from "@leadgrep/types";

export const INTENT_CATEGORY_LABELS: Record<IntentCategory, string> = {
  active_buying: "Active buying",
  seeking_recommendation: "Seeking recommendation",
  problem_aware: "Problem aware",
  competitor_comparison: "Comparing competitors",
  general_discussion: "General discussion",
  irrelevant: "Irrelevant",
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  replied: "Replied",
  qualified: "Qualified",
  won: "Won",
  dismissed: "Dismissed",
};

export const RUN_STATUS_LABELS: Record<MonitorRunStatus, string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
};

export function formatInterval(minutes: number): string {
  if (minutes < 60) return `Every ${minutes} min`;
  if (minutes === 60) return "Every hour";
  if (minutes < 1440) return `Every ${minutes / 60} hours`;
  return "Every day";
}

/** Tailwind classes for an intent score chip: high intent stands out, low intent recedes. */
export function scoreTone(score: number | null): string {
  if (score === null) return "bg-muted text-muted-foreground";
  if (score >= 7) return "bg-hot text-hot-foreground";
  if (score >= 4) return "bg-hot-soft text-hot-soft-foreground";
  return "bg-muted text-muted-foreground";
}

/** Splits a textarea (one item per line or comma-separated) into a list. */
export function toList(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function textOrNull(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
}
