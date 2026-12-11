import { cn } from "cn";
import { Globe } from "lucide-react";
import { isSourceId, SOURCE_BRANDS } from "@/lib/sources";

const tileClassName =
  "inline-grid size-6 shrink-0 place-items-center rounded-md text-[10px] leading-none font-bold text-white";

/** A source's tile; providers without one (e.g. websites) get a neutral globe. */
export function SourceMark({ provider, className }: { provider: string; className?: string }) {
  if (!isSourceId(provider)) {
    return (
      <span aria-hidden className={cn(tileClassName, "bg-slate-500", className)}>
        <Globe className="size-[60%]" />
      </span>
    );
  }
  const source = SOURCE_BRANDS[provider];
  return (
    <span aria-hidden className={cn(tileClassName, source.tone, className)}>
      {source.mark}
    </span>
  );
}
