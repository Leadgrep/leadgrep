/** When a run has no `since` (a monitor's first run), sources look back this far. */
export const DEFAULT_WINDOW_MS = 7 * 24 * 3_600_000;

export function windowStart(since: Date | undefined, now: Date): Date {
  return since ?? new Date(now.getTime() - DEFAULT_WINDOW_MS);
}

/** `YYYY-MM-DD` in UTC. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
