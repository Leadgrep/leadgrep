import type { Monitor } from "@leadgrep/types";

const MINUTE_MS = 60_000;

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE_MS);
}

/** New active monitors are due immediately so the first discovery happens right away. */
export function initialNextRunAt(isActive: boolean, now: Date): Date | null {
  return isActive ? now : null;
}

/** After a scheduled dispatch the next run is one interval later. Paused monitors have none. */
export function nextRunAfterDispatch(
  monitor: Pick<Monitor, "isActive" | "pollingIntervalMinutes">,
  now: Date,
): Date | null {
  return monitor.isActive ? addMinutes(now, monitor.pollingIntervalMinutes) : null;
}

/**
 * When the interval changes, keep the cadence anchored to the last run: due at
 * `lastRunAt + interval`, or now if that moment has already passed (or it never ran).
 */
export function rescheduleForInterval(
  lastRunAt: Date | null,
  pollingIntervalMinutes: number,
  now: Date,
): Date {
  if (!lastRunAt) return now;
  const due = addMinutes(lastRunAt, pollingIntervalMinutes);
  return due.getTime() > now.getTime() ? due : now;
}

/** A monitor needs at least one keyword or a boolean query to search. */
export function hasSearchTerms(monitor: Pick<Monitor, "keywords" | "booleanQuery">): boolean {
  return monitor.keywords.length > 0 || Boolean(monitor.booleanQuery?.trim());
}
