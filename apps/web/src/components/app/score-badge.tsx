import { cn } from "cn";
import { scoreTone } from "@/lib/format";

export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-sm font-semibold tabular-nums",
        scoreTone(score),
        className,
      )}
      title={
        score === null ? "Not scored (AI scoring was not configured)" : `Intent score ${score}/10`
      }
    >
      {score ?? "–"}
    </span>
  );
}
