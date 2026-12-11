/**
 * Dashboard charts, rendered on the server as HTML (no chart library).
 * Colors: muted blue (--chart-1) for leads below the high-intent threshold, green (--chart-2) for
 * high intent. The pair passes the dataviz palette validator on the dark card surface. Text never
 * uses a series color; each chart has a legend (two series), a hover/focus tooltip per mark and a
 * table.
 */
import { cn } from "cn";

const dayFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/** A clean axis maximum (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10ⁿ) with ~10% headroom over `value`. */
function niceMax(value: number): number {
  const target = value * 1.1;
  if (target <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (step * magnitude >= target) return step * magnitude;
  }
  return 10 * magnitude;
}

export function IntentLegend({ threshold }: { threshold: number }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px] bg-chart-2" aria-hidden />
        High intent ({threshold}+)
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-[3px] bg-chart-1" aria-hidden />
        Other
      </li>
    </ul>
  );
}

function Tooltip({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="presentation"
      className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-lg group-hover:block group-focus-visible:block"
    >
      {children}
    </span>
  );
}

/** Leads per day, stacked: other (bottom) and high intent (top). */
export function TrendChart({
  days,
  threshold,
}: {
  days: { day: string; count: number; highIntent: number }[];
  threshold: number;
}) {
  const max = niceMax(Math.max(0, ...days.map((entry) => entry.count)));
  const ticks = [max, max / 2, 0];
  const peak = days.reduce((best, entry) => (entry.count > best.count ? entry : best), days[0]!);
  const total = days.reduce((sum, entry) => sum + entry.count, 0);

  return (
    <div>
      <div className="relative flex h-52 gap-3">
        <div className="flex w-8 flex-col justify-between text-right text-[11px] text-muted-foreground tabular-nums">
          {ticks.map((tick) => (
            <span key={tick} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {tick}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {ticks.map((tick, index) => (
            <span
              key={tick}
              aria-hidden
              className="absolute inset-x-0 h-px bg-border"
              style={{ top: `${(index / (ticks.length - 1)) * 100}%` }}
            />
          ))}
          <ol
            className="relative flex h-full items-end justify-between gap-1"
            aria-label={`Leads discovered per day, last ${days.length} days: ${total} in total`}
          >
            {days.map((entry) => {
              const other = entry.count - entry.highIntent;
              const label = `${formatDay(entry.day)}: ${entry.count} lead${entry.count === 1 ? "" : "s"}, ${entry.highIntent} high intent`;
              return (
                <li
                  key={entry.day}
                  tabIndex={0}
                  aria-label={label}
                  className="group relative flex h-full flex-1 cursor-default items-end justify-center rounded-md outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Tooltip>
                    <span className="font-semibold">{formatDay(entry.day)}</span> · {entry.count}{" "}
                    total · {entry.highIntent} high intent
                  </Tooltip>
                  <span
                    className="flex w-full max-w-6 flex-col justify-end gap-0.5"
                    style={{ height: `${(entry.count / max) * 100}%` }}
                  >
                    {entry.highIntent > 0 ? (
                      <span
                        className="w-full rounded-t-[4px] bg-chart-2"
                        style={{ flexGrow: entry.highIntent }}
                      />
                    ) : null}
                    {other > 0 ? (
                      <span
                        className={cn(
                          "w-full bg-chart-1",
                          entry.highIntent === 0 && "rounded-t-[4px]",
                        )}
                        style={{ flexGrow: other }}
                      />
                    ) : null}
                  </span>
                  {entry === peak && entry.count > 0 ? (
                    <span
                      aria-hidden
                      className="absolute text-[11px] font-semibold text-foreground tabular-nums"
                      style={{ bottom: `calc(${(entry.count / max) * 100}% + 4px)` }}
                    >
                      {entry.count}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-11 text-[11px] text-muted-foreground">
        <span>{formatDay(days[0]!.day)}</span>
        <span>{formatDay(days[Math.floor(days.length / 2)]!.day)}</span>
        <span>{formatDay(days.at(-1)!.day)}</span>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
          View as table
        </summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Day (UTC)</th>
              <th className="py-1 text-right font-medium">Leads</th>
              <th className="py-1 text-right font-medium">High intent ({threshold}+)</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {days.map((entry) => (
              <tr key={entry.day} className="border-t">
                <td className="py-1">{formatDay(entry.day)}</td>
                <td className="py-1 text-right">{entry.count}</td>
                <td className="py-1 text-right">{entry.highIntent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Count per intent score 1–10, high-intent scores in orange. */
export function ScoreColumns({
  distribution,
  threshold,
}: {
  distribution: { score: number; count: number }[];
  threshold: number;
}) {
  const max = Math.max(1, ...distribution.map((entry) => entry.count));
  return (
    <div>
      <ol
        className="flex h-40 items-end justify-between gap-1.5"
        aria-label="Leads per intent score"
      >
        {distribution.map(({ score, count }) => (
          <li
            key={score}
            tabIndex={0}
            aria-label={`Score ${score}: ${count} lead${count === 1 ? "" : "s"}`}
            className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-md outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Tooltip>
              Score {score} · {count} lead{count === 1 ? "" : "s"}
            </Tooltip>
            <span aria-hidden className="text-[11px] text-muted-foreground tabular-nums">
              {count > 0 ? count : ""}
            </span>
            <span
              aria-hidden
              className={cn(
                "w-full max-w-6 rounded-t-[4px]",
                score >= threshold ? "bg-chart-2" : "bg-chart-1",
              )}
              style={{ height: count > 0 ? `max(2px, ${(count / max) * 75}%)` : 0 }}
            />
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex justify-between gap-1.5 border-t pt-1.5 text-[11px] text-muted-foreground tabular-nums">
        {distribution.map(({ score }) => (
          <span key={score} className="flex-1 text-center">
            {score}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One horizontal bar per row (a single series), value at the bar's tip. */
export function HorizontalBars({
  rows,
  emptyText,
}: {
  rows: { key: string; label: React.ReactNode; count: number; href?: string }[];
  emptyText: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">
            {row.href ? (
              <a className="hover:text-foreground hover:underline" href={row.href}>
                {row.label}
              </a>
            ) : (
              row.label
            )}
          </span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-3 rounded-r-[4px] bg-chart-1"
              style={{ width: `max(3px, ${(row.count / max) * 85}%)` }}
            />
            <span className="text-xs font-medium tabular-nums">{row.count}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
