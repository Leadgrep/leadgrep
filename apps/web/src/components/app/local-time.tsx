"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;
/** False during server rendering and hydration, true afterwards: avoids hydration mismatches. */
function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

const UTC_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function relative(date: Date): string {
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(seconds, "second");
}

/** A timestamp shown in the viewer's time zone (UTC until the page is interactive). */
export function LocalTime({
  value,
  mode = "absolute",
}: {
  value: Date | string | null;
  mode?: "absolute" | "relative";
}) {
  const isClient = useIsClient();
  if (!value) return <span className="text-muted-foreground">—</span>;
  const date = new Date(value);
  const text = !isClient
    ? `${UTC_FORMAT.format(date)} UTC`
    : mode === "relative"
      ? relative(date)
      : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <time dateTime={date.toISOString()} title={isClient ? date.toLocaleString() : undefined}>
      {text}
    </time>
  );
}
