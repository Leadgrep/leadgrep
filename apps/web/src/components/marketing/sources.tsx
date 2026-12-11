import { SourceMark as ProviderMark } from "@/components/brand/source-mark";
import { SOURCE_BRANDS, type SourceId } from "@/lib/sources";

/** The sources LeadGrep searches, in display order. */
export const SOURCES = (Object.keys(SOURCE_BRANDS) as SourceId[]).map((id) => ({
  id,
  name: SOURCE_BRANDS[id].name,
}));

export type SourceName = (typeof SOURCE_BRANDS)[SourceId]["name"];

function idFor(name: SourceName): SourceId {
  return SOURCES.find((source) => source.name === name)!.id;
}

export function SourceMark({ name, className }: { name: SourceName; className?: string }) {
  return <ProviderMark provider={idFor(name)} className={className} />;
}

export function SourceChip({ name }: { name: SourceName }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pr-4 pl-1.5 text-sm font-medium shadow-xs">
      <SourceMark name={name} />
      {name}
    </span>
  );
}
