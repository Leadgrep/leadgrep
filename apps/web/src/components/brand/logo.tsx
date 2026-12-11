import { cn } from "cn";
import { ScanSearch } from "lucide-react";

/** The LeadGrep mark: a lens on a blue-to-violet tile. Decorative; pair it with the name. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-7 shrink-0 place-items-center rounded-lg bg-linear-to-br from-blue-600 to-violet-600 text-white shadow-sm shadow-blue-600/30",
        className,
      )}
    >
      <ScanSearch className="size-4" strokeWidth={2.25} />
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      LeadGrep
    </span>
  );
}
