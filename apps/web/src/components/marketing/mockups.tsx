/**
 * Product illustrations for the marketing pages. They are drawings of the real screens filled
 * with made-up example posts, never real leads, and each says so in its caption or label.
 */
import { cn } from "cn";
import {
  Check,
  Copy,
  ExternalLink,
  Gauge,
  Inbox,
  KeyRound,
  Radar,
  Sparkles,
  FolderKanban,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { SourceMark, type SourceName } from "./sources";

function Score({ value, size = "md" }: { value: number; size?: "md" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-lg font-semibold tabular-nums",
        value >= 7 ? "bg-hot text-hot-foreground" : "bg-hot-soft text-hot-soft-foreground",
        size === "lg" ? "size-14 text-2xl" : "size-8 text-sm",
      )}
    >
      {value}
    </span>
  );
}

const EXAMPLE_LEADS: {
  source: SourceName;
  score: number;
  category: string;
  text: string;
  when: string;
}[] = [
  {
    source: "Reddit",
    score: 9,
    category: "Seeking a recommendation",
    text: "Any recommendations for a lightweight CRM for a 5-person agency? The big ones are overkill for us.",
    when: "4m",
  },
  {
    source: "LinkedIn",
    score: 8,
    category: "Comparing alternatives",
    text: "We're evaluating alternatives to our support tool after pricing doubled at renewal. What are you using?",
    when: "18m",
  },
  {
    source: "X",
    score: 7,
    category: "Describing a pain",
    text: "Spent another Friday copying leads from spreadsheets into our CRM. There has to be a better way.",
    when: "1h",
  },
  {
    source: "Hacker News",
    score: 4,
    category: "General discussion",
    text: "Interesting thread on how small teams handle customer follow-ups without a dedicated tool.",
    when: "3h",
  },
];

/** The hero: the lead inbox with an open lead, in a window frame. */
export function HeroMockup() {
  const [selected, ...rest] = EXAMPLE_LEADS;
  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl shadow-blue-900/10 ring-1 ring-slate-900/5">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="ml-3 text-xs font-medium text-slate-500">LeadGrep · Lead inbox</span>
        </div>
        <div className="grid text-left md:grid-cols-[3.25rem_1fr_17rem]">
          <div className="hidden flex-col items-center gap-3 border-r border-slate-200 py-4 md:flex">
            <LogoMark className="size-7" />
            {[Gauge, Inbox, Radar, FolderKanban, KeyRound].map((Icon, index) => (
              <span
                key={index}
                className={cn(
                  "grid size-8 place-items-center rounded-lg text-slate-400",
                  index === 1 && "bg-blue-50 text-blue-600",
                )}
              >
                <Icon className="size-4" />
              </span>
            ))}
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-semibold text-slate-900">Highest intent first</span>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                Score 7+
              </span>
            </div>
            <ul className="divide-y divide-slate-100">
              {[selected!, ...rest].map((lead, index) => (
                <li
                  key={lead.text}
                  className={cn(
                    "flex gap-3 px-4 py-3",
                    index === 0 && "bg-blue-50/60 shadow-[inset_3px_0_0_#2563eb]",
                  )}
                >
                  <Score value={lead.score} />
                  <div className="min-w-0 space-y-1">
                    <p className="line-clamp-2 text-[13px] leading-snug text-slate-800">
                      {lead.text}
                    </p>
                    <p className="flex items-center gap-2 text-[11px] text-slate-500">
                      <SourceMark name={lead.source} className="size-4 rounded text-[7px]" />
                      {lead.source} · {lead.category} · {lead.when}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="hidden border-l border-slate-200 bg-slate-50/60 p-4 md:block">
            <div className="flex items-center gap-3">
              <Score value={selected!.score} size="lg" />
              <div>
                <p className="text-xs font-medium text-slate-500">Buying intent</p>
                <p className="text-sm font-semibold text-slate-900">{selected!.category}</p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Asks for a recommendation, names team size and a clear dislike of heavy tools.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["Asking for tools", "Small team", "Budget-aware"].map((signal) => (
                <span
                  key={signal}
                  className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600"
                >
                  {signal}
                </span>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
                <Sparkles className="size-3.5 text-violet-600" /> Suggested reply
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                For a team of five, look for something you can set up in an afternoon. (I work on
                one of these, so I&apos;m biased…)
              </p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[10px] font-medium text-white">
                <Copy className="size-3" /> Copy reply
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -top-5 -left-4 hidden items-center gap-2.5 rounded-xl border border-white/60 bg-white/80 px-3 py-2 shadow-lg shadow-slate-900/10 backdrop-blur-md lg:flex">
        <SourceMark name="Reddit" />
        <div className="text-left">
          <p className="text-xs font-semibold text-slate-900">New high-intent lead</p>
          <p className="text-[11px] text-slate-500">Intent 9/10 · Seeking a recommendation</p>
        </div>
      </div>
      <div className="absolute -right-4 -bottom-5 hidden items-center gap-2 rounded-xl border border-white/60 bg-white/80 px-3 py-2 shadow-lg shadow-slate-900/10 backdrop-blur-md lg:flex">
        <span className="grid size-6 place-items-center rounded-full bg-emerald-100 text-emerald-700">
          <Check className="size-3.5" />
        </span>
        <p className="text-xs font-semibold text-slate-900">You post it. LeadGrep never does.</p>
      </div>
      <figcaption className="mt-8 text-center text-xs text-muted-foreground">
        Illustration with example posts.
      </figcaption>
    </figure>
  );
}

function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xl shadow-blue-900/5 ring-1 ring-slate-900/5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function ExampleLabel() {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
      Example
    </span>
  );
}

/** One lead's AI assessment. */
export function ScoringMockup() {
  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Score value={8} size="lg" />
          <div>
            <p className="text-xs font-medium text-slate-500">Buying intent</p>
            <p className="font-semibold text-slate-900">Comparing alternatives</p>
          </div>
        </div>
        <ExampleLabel />
      </div>
      <dl className="mt-5 space-y-4 text-sm">
        <div>
          <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Why</dt>
          <dd className="mt-1 text-slate-700">
            Actively evaluating replacements after a price increase, and asks peers what they use.
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Pain point
          </dt>
          <dd className="mt-1 text-slate-700">Renewal price doubled; support has gone quiet.</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Buying signals
          </dt>
          <dd className="mt-2 flex flex-wrap gap-1.5">
            {["Evaluating now", "Price trigger", "Asks for options"].map((signal) => (
              <span
                key={signal}
                className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
              >
                {signal}
              </span>
            ))}
          </dd>
        </div>
      </dl>
    </Panel>
  );
}

/** A monitor's matching rules. */
export function QueryMockup() {
  return (
    <Panel>
      <div className="flex items-center justify-between">
        <p className="font-semibold text-slate-900">Monitor: CRM buyers</p>
        <ExampleLabel />
      </div>
      <div className="mt-4 space-y-4 text-sm">
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Keywords</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["crm alternative", "recommend a crm", "outgrew spreadsheets"].map((keyword) => (
              <span
                key={keyword}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700"
              >
                {keyword}
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Boolean query
          </p>
          <p className="mt-2 rounded-lg bg-slate-950 px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-100">
            (<span className="text-sky-300">&quot;alternative to&quot;</span>{" "}
            <span className="text-violet-300">OR</span>{" "}
            <span className="text-sky-300">&quot;recommend&quot;</span>){" "}
            <span className="text-violet-300">AND</span> crm{" "}
            <span className="text-violet-300">NOT</span> (hiring{" "}
            <span className="text-violet-300">OR</span> job)
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex -space-x-1">
            {(["Reddit", "LinkedIn", "X", "Hacker News"] as const).map((source) => (
              <SourceMark key={source} name={source} className="ring-2 ring-white" />
            ))}
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            Every 15 minutes
          </span>
        </div>
      </div>
    </Panel>
  );
}

/** A reply draft that the user copies and posts. */
export function ReplyMockup() {
  return (
    <Panel>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Sparkles className="size-4 text-violet-600" /> Suggested reply
        </p>
        <ExampleLabel />
      </div>
      <div className="mt-4 rounded-xl border-l-2 border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        “We&apos;re evaluating alternatives to our support tool after pricing doubled…”
      </div>
      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        Price jumps at renewal are rough. Worth checking whether the tools you shortlist bill per
        seat or per ticket, since that changes a lot at your size. Disclosure: I help build one of
        them, happy to share how we compare.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">
          <Copy className="size-3.5" /> Copy reply
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700">
          Open original <ExternalLink className="size-3.5" />
        </span>
      </div>
    </Panel>
  );
}

/** Leads moving through statuses. */
export function PipelineMockup() {
  const columns = [
    {
      title: "New",
      tone: "bg-blue-500",
      cards: ["Lightweight CRM for an agency", "Outgrew spreadsheets"],
    },
    { title: "Contacted", tone: "bg-violet-500", cards: ["Support tool renewal"] },
    { title: "Replied", tone: "bg-amber-500", cards: ["Follow-ups at a startup"] },
    { title: "Won", tone: "bg-emerald-500", cards: ["Agency of five"] },
  ];
  return (
    <Panel className="p-4">
      <div className="mb-3 flex items-center justify-between px-1">
        <p className="text-sm font-semibold text-slate-900">Pipeline</p>
        <ExampleLabel />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {columns.map((column) => (
          <div key={column.title} className="rounded-xl bg-slate-50 p-2">
            <p className="flex items-center gap-1.5 px-1 pb-2 text-xs font-semibold text-slate-700">
              <span className={cn("size-2 rounded-full", column.tone)} />
              {column.title}
            </p>
            <div className="space-y-2">
              {column.cards.map((card) => (
                <div
                  key={card}
                  className="rounded-lg border border-slate-200 bg-white p-2 text-[11px] leading-snug text-slate-700 shadow-xs"
                >
                  {card}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
