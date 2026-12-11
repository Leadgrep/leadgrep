import { cn } from "cn";

/**
 * The sources LeadGrep searches, with a small monogram tile each (no third-party logos).
 * Keep in step with the providers in `@leadgrep/providers`.
 */
export const SOURCES = [
  { name: "Reddit", mark: "r/", tone: "bg-orange-600" },
  { name: "LinkedIn", mark: "in", tone: "bg-sky-700" },
  { name: "X", mark: "X", tone: "bg-slate-900" },
  { name: "Hacker News", mark: "Y", tone: "bg-orange-500" },
  { name: "Threads", mark: "@", tone: "bg-slate-800" },
  { name: "Bluesky", mark: "bs", tone: "bg-blue-500" },
  { name: "Quora", mark: "Q", tone: "bg-red-700" },
  { name: "Stack Overflow", mark: "SO", tone: "bg-amber-600" },
] as const;

export type SourceName = (typeof SOURCES)[number]["name"];

export function SourceMark({ name, className }: { name: SourceName; className?: string }) {
  const source = SOURCES.find((candidate) => candidate.name === name)!;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-6 shrink-0 place-items-center rounded-md text-[10px] font-bold text-white",
        source.tone,
        className,
      )}
    >
      {source.mark}
    </span>
  );
}

export function SourceChip({ name }: { name: SourceName }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pr-4 pl-1.5 text-sm font-medium shadow-xs">
      <SourceMark name={name} />
      {name}
    </span>
  );
}
