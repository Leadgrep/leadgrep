import { cn } from "cn";
import { ScanSearch } from "lucide-react";

/** The LeadGrep mark: a lens on a green tile. Decorative; pair it with the name. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground shadow-[0_0_20px_-4px_var(--primary)]",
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
