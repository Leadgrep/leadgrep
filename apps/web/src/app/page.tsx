import {
  ArrowRight,
  BellOff,
  Check,
  ChevronDown,
  Code2,
  Database,
  Filter,
  History,
  KeyRound,
  LockKeyhole,
  type LucideIcon,
  Minus,
  Radar,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  HeroMockup,
  PipelineMockup,
  QueryMockup,
  ReplyMockup,
  ScoringMockup,
} from "@/components/marketing/mockups";
import { REPOSITORY_URL, SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { SOURCES, SourceChip } from "@/components/marketing/sources";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: { absolute: "LeadGrep · Find buyers in public conversations" },
  description:
    "LeadGrep watches Reddit, LinkedIn, X, Hacker News and more for people describing the problems your product solves, and scores their buying intent with AI. Open source and self-hosted.",
};

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col bg-white text-slate-900">
      <SiteHeader />
      <main className="flex-1">
        <Hero />
        <SourcesStrip />
        <Problem />
        <HowItWorks />
        <FeatureRows />
        <Bento />
        <Comparison />
        <SelfHost />
        <Faq />
        <ClosingCallToAction />
      </main>
      <SiteFooter />
    </div>
  );
}

const reveal =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-700 motion-safe:fill-mode-both";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-semibold tracking-wide text-blue-700 uppercase">{children}</p>;
}

function SectionHeading({
  eyebrow,
  title,
  body,
  center = false,
}: {
  eyebrow: string;
  title: React.ReactNode;
  body?: string;
  center?: boolean;
}) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-3xl font-bold text-balance sm:text-4xl">{title}</h2>
      {body ? <p className="mt-4 text-lg text-pretty text-slate-600">{body}</p> : null}
    </div>
  );
}

function PrimaryCta({ children = "Start finding leads" }: { children?: React.ReactNode }) {
  return (
    <Button asChild className="h-12 rounded-xl px-6 text-base">
      <Link href="/sign-up">
        {children} <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

function SecondaryCta() {
  return (
    <Button
      asChild
      variant="outline"
      className="h-12 rounded-xl border-slate-300 bg-white px-6 text-base"
    >
      <a href={REPOSITORY_URL}>
        <Code2 aria-hidden /> Self-host from GitHub
      </a>
    </Button>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="bg-grid absolute inset-0 mask-[radial-gradient(ellipse_at_top,black,transparent_70%)]"
      />
      <div
        aria-hidden
        className="absolute -top-40 left-1/2 h-[36rem] w-[60rem] -translate-x-1/2 rounded-full bg-linear-to-br from-blue-400/30 via-violet-400/20 to-orange-300/20 blur-3xl"
      />
      <div className="relative mx-auto max-w-6xl px-6 pt-20 pb-24 sm:pt-28">
        <div className={`mx-auto max-w-3xl text-center ${reveal}`}>
          <a
            href={REPOSITORY_URL}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-3 py-1 text-xs font-medium text-slate-600 shadow-xs backdrop-blur transition-colors hover:text-slate-900"
          >
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
            Open source · AGPL-3.0 · Self-hosted
          </a>
          <h1 className="mt-7 text-4xl font-extrabold text-balance sm:text-6xl sm:leading-[1.05]">
            Find buyers in the conversations{" "}
            <span className="text-gradient">already happening</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-slate-600 sm:text-xl">
            LeadGrep watches Reddit, LinkedIn, X, Hacker News and more for people describing the
            problems your product solves. AI scores their buying intent, so you reply to the right
            posts first.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <PrimaryCta />
            <SecondaryCta />
          </div>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-slate-600">
            {["Public posts only", "Never posts for you", "Bring your own AI key"].map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-emerald-600" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className={`mx-auto mt-16 max-w-5xl motion-safe:delay-150 ${reveal}`}>
          <HeroMockup />
        </div>
      </div>
    </section>
  );
}

function SourcesStrip() {
  return (
    <section id="sources" className="scroll-mt-20 border-y border-slate-200 bg-slate-50/70">
      <div className="mx-auto max-w-6xl px-6 py-12 text-center">
        <p className="text-sm font-semibold text-slate-600">
          Listening where your buyers ask for help · {SOURCES.length} sources
        </p>
        <ul className="mt-6 flex flex-wrap justify-center gap-3">
          {SOURCES.map((source) => (
            <li key={source.name}>
              <SourceChip name={source.name} />
            </li>
          ))}
        </ul>
        <p className="mt-5 text-xs text-slate-500">
          Hacker News uses its free official API. The others run through one SocialCrawl key; X and
          Reddit can use TwexAPI or redditapis.com instead.
        </p>
      </div>
    </section>
  );
}

function Problem() {
  const before = [
    "Every mention of a keyword, mostly noise",
    "Job posts, news and memes in the same feed",
    "You read hundreds of posts to find one buyer",
  ];
  const after = [
    "Only posts where someone describes a need",
    "Scored 1–10 for buying intent, with a reason",
    "The best conversations first, ready to reply",
  ];
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <SectionHeading
        center
        eyebrow="Why LeadGrep"
        title="Keyword alerts tell you who said a word. LeadGrep tells you who wants to buy."
      />
      <div className="mt-14 grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-8">
          <p className="flex items-center gap-2 font-semibold text-slate-700">
            <BellOff className="size-5 text-slate-500" aria-hidden /> Keyword alerts
          </p>
          <ul className="mt-6 space-y-4">
            {before.map((item) => (
              <li key={item} className="flex gap-3 text-slate-600">
                <X className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-50 via-white to-violet-50 p-8 shadow-lg shadow-blue-900/5">
          <p className="flex items-center gap-2 font-semibold text-blue-800">
            <Target className="size-5" aria-hidden /> LeadGrep
          </p>
          <ul className="mt-6 space-y-4">
            {after.map((item) => (
              <li key={item} className="flex gap-3 text-slate-800">
                <Check className="mt-0.5 size-5 shrink-0 text-blue-600" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    icon: Sparkles,
    title: "Describe your product",
    body: "What it does, who it's for and the problems it solves. The AI judges every post against this.",
  },
  {
    icon: Radar,
    title: "Choose what to watch",
    body: "Phrases people use when they need you, like “alternative to” or “recommend a”, plus words to always skip.",
  },
  {
    icon: Target,
    title: "Reply to the best posts",
    body: "New posts are scored, deduplicated and collected in one inbox, highest intent first.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 bg-slate-950 text-white">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-wide text-blue-300 uppercase">
            How it works
          </p>
          <h2 className="mt-3 text-3xl font-bold text-balance sm:text-4xl">
            From a product description to your first leads in minutes.
          </h2>
        </div>
        <ol className="mt-14 grid gap-6 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body }, index) => (
            <li
              key={title}
              className="relative rounded-3xl border border-white/10 bg-white/[0.04] p-7"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl bg-blue-500/15 text-blue-300">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="font-mono text-sm text-white/40">0{index + 1}</span>
              </div>
              <h3 className="mt-6 text-lg font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-300">{body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const ROWS: {
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  visual: React.ReactNode;
}[] = [
  {
    eyebrow: "Intent scoring",
    title: "Every post gets a score and a reason you can check",
    body: "The model reads each post against your product description and explains its call, so you can trust the order of your inbox.",
    points: [
      "Score from 1 to 10 with a category",
      "Pain points and buying signals pulled out",
      "Irrelevant and low-intent posts never reach the inbox",
    ],
    visual: <ScoringMockup />,
  },
  {
    eyebrow: "Precise matching",
    title: "Match exactly what you mean, skip what you don't",
    body: "Keywords, exact phrases, exclusions and full boolean queries per monitor. Checks run every 15 minutes to once a day, or on demand.",
    points: [
      "AND, OR, NOT and parentheses",
      "Exclusions per project and per monitor",
      "Backfill the last 7, 14 or 30 days in one click",
    ],
    visual: <QueryMockup />,
  },
  {
    eyebrow: "Reply drafts",
    title: "Start the conversation without sounding like a bot",
    body: "Draft a helpful reply that answers the post and, where it fits, mentions your product with a clear disclosure. You edit it and post it yourself.",
    points: [
      "Grounded in the post and your product",
      "Disclosure included when you are mentioned",
      "LeadGrep never posts on your behalf",
    ],
    visual: <ReplyMockup />,
  },
  {
    eyebrow: "Pipeline",
    title: "A lead pipeline, not another feed",
    body: "Move leads from new to contacted, replied, qualified and won. Every change is kept in the lead's history.",
    points: [
      "Filter by score, status, project, monitor and run",
      "See exactly which run found each lead",
      "REST API for your own workflows",
    ],
    visual: <PipelineMockup />,
  },
];

function FeatureRows() {
  return (
    <section id="features" className="scroll-mt-20 mx-auto max-w-6xl px-6 py-24">
      <SectionHeading
        center
        eyebrow="Features"
        title="Everything between a public post and a real conversation"
      />
      <div className="mt-20 space-y-24">
        {ROWS.map((row, index) => (
          <div key={row.title} className="grid items-center gap-12 lg:grid-cols-2">
            <div className={index % 2 === 1 ? "lg:order-2" : undefined}>
              <Eyebrow>{row.eyebrow}</Eyebrow>
              <h3 className="mt-3 text-2xl font-bold text-balance sm:text-3xl">{row.title}</h3>
              <p className="mt-4 text-lg text-pretty text-slate-600">{row.body}</p>
              <ul className="mt-6 space-y-3">
                {row.points.map((point) => (
                  <li key={point} className="flex gap-3 text-slate-700">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-700">
                      <Check className="size-3.5" aria-hidden />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div
              className={`relative isolate ${index % 2 === 1 ? "lg:order-1" : ""} before:absolute before:-inset-6 before:-z-10 before:rounded-[2rem] before:bg-linear-to-br before:from-blue-100/70 before:to-violet-100/50`}
            >
              {row.visual}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const BENTO: { icon: LucideIcon; title: string; body: string; wide?: boolean }[] = [
  {
    icon: KeyRound,
    title: "Your own AI key",
    body: "Bring a Gemini or OpenAI key. Requests go straight from your server to the provider, at your cost, with no markup.",
    wide: true,
  },
  {
    icon: LockKeyhole,
    title: "Encrypted credentials",
    body: "Source and AI keys are encrypted with AES-256-GCM and never sent back to the browser.",
  },
  {
    icon: Users,
    title: "Workspaces and roles",
    body: "Several workspaces per account, with owner, admin and member roles.",
  },
  {
    icon: Filter,
    title: "Deduplicated",
    body: "A post becomes one lead per project, however many monitors find it.",
  },
  {
    icon: History,
    title: "Run history",
    body: "Every run shows what was fetched, filtered and found, with a link to those leads.",
  },
  {
    icon: Database,
    title: "Your data, your database",
    body: "Everything lives in your PostgreSQL. Self-host with Docker Compose on amd64 or arm64.",
    wide: true,
  },
];

function Bento() {
  return (
    <section className="border-y border-slate-200 bg-slate-50/70">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <SectionHeading
          eyebrow="Built for trust"
          title="Signal over noise, on infrastructure you control"
          body="Open source from the first line, with security decisions you can read."
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BENTO.map(({ icon: Icon, title, body, wide }) => (
            <div
              key={title}
              className={`rounded-3xl border border-slate-200 bg-white p-7 shadow-xs transition-shadow duration-200 hover:shadow-lg hover:shadow-blue-900/5 ${wide ? "lg:col-span-2" : ""}`}
            >
              <span className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-5 text-lg font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

type Mark = "yes" | "no" | "partly";

const COMPARISON: { label: string; leadgrep: Mark; alerts: Mark; suites: Mark }[] = [
  { label: "Scores buying intent with AI", leadgrep: "yes", alerts: "no", suites: "partly" },
  {
    label: "Finds leads, not just brand mentions",
    leadgrep: "yes",
    alerts: "partly",
    suites: "partly",
  },
  { label: "Drafts replies you post yourself", leadgrep: "yes", alerts: "no", suites: "no" },
  { label: "Boolean queries and exclusions", leadgrep: "yes", alerts: "partly", suites: "yes" },
  { label: "Self-hosted, data in your database", leadgrep: "yes", alerts: "no", suites: "no" },
  { label: "Open source", leadgrep: "yes", alerts: "no", suites: "no" },
];

const MARK_LABEL: Record<Mark, string> = { yes: "Yes", no: "No", partly: "Partly" };

function MarkCell({ mark }: { mark: Mark }) {
  const icon =
    mark === "yes" ? (
      <span className="grid size-7 place-items-center rounded-full bg-blue-600 text-white">
        <Check className="size-4" aria-hidden />
      </span>
    ) : mark === "partly" ? (
      <span className="grid size-7 place-items-center rounded-full bg-slate-100 text-slate-500">
        <Minus className="size-4" aria-hidden />
      </span>
    ) : (
      <span className="grid size-7 place-items-center rounded-full bg-slate-100 text-slate-400">
        <X className="size-4" aria-hidden />
      </span>
    );
  return (
    <td className="px-4 py-4">
      <span className="flex justify-center">
        {icon}
        <span className="sr-only">{MARK_LABEL[mark]}</span>
      </span>
    </td>
  );
}

function Comparison() {
  return (
    <section id="compare" className="scroll-mt-20 mx-auto max-w-6xl px-6 py-24">
      <SectionHeading
        center
        eyebrow="Compare"
        title="Built for finding customers, not counting mentions"
        body="How LeadGrep differs from the two kinds of tools teams usually try first."
      />
      <div className="mt-14 overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full min-w-[40rem] text-left">
          <thead>
            <tr className="border-b border-slate-200 text-sm">
              <th scope="col" className="px-6 py-5 font-semibold text-slate-500">
                <span className="sr-only">Capability</span>
              </th>
              <th
                scope="col"
                className="bg-blue-50/70 px-4 py-5 text-center font-semibold text-blue-800"
              >
                LeadGrep
              </th>
              <th scope="col" className="px-4 py-5 text-center font-semibold text-slate-700">
                Keyword alert bots
              </th>
              <th scope="col" className="px-4 py-5 text-center font-semibold text-slate-700">
                Brand monitoring suites
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {COMPARISON.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="px-6 py-4 font-medium text-slate-800">
                  {row.label}
                </th>
                <MarkCell mark={row.leadgrep} />
                <MarkCell mark={row.alerts} />
                <MarkCell mark={row.suites} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">
        A general comparison of tool categories; individual products vary.
      </p>
    </section>
  );
}

function SelfHost() {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-24">
      <div className="grid gap-10 overflow-hidden rounded-[2rem] bg-slate-950 p-8 text-white sm:p-12 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="text-sm font-semibold tracking-wide text-blue-300 uppercase">
            Self-host in minutes
          </p>
          <h2 className="mt-3 text-3xl font-bold text-balance sm:text-4xl">
            One compose file. Your server. Your leads.
          </h2>
          <p className="mt-4 text-lg text-slate-300">
            Released images for amd64 and arm64, migrations that run on start, and docs for HTTPS,
            upgrades and backups.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button
              asChild
              className="h-11 rounded-xl bg-white px-5 text-slate-900 hover:bg-slate-100"
            >
              <a href={`${REPOSITORY_URL}/blob/main/docs/deployment.md`}>Read the guide</a>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-xl border-white/20 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white"
            >
              <a href={REPOSITORY_URL}>
                <Code2 aria-hidden /> Star on GitHub
              </a>
            </Button>
          </div>
        </div>
        <pre className="rounded-2xl border border-white/10 bg-black/40 p-5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-300 sm:text-[13px]">
          <code>
            <span className="text-slate-500"># download the v0.1.0 release files</span>
            {"\n"}RELEASE=https://github.com/Leadgrep/leadgrep/releases/download/v0.1.0
            {"\n"}curl -fsSLO $RELEASE/docker-compose.yml
            {"\n"}curl -fsSL -o .env $RELEASE/env.example
            {"\n\n"}
            <span className="text-slate-500"># add your secrets and keys to .env, then</span>
            {"\n"}
            <span className="text-emerald-300">docker compose up -d</span>
          </code>
        </pre>
      </div>
    </section>
  );
}

const FAQS = [
  {
    q: "What does LeadGrep do?",
    a: "It searches public posts for the problems your product solves, scores each new post for buying intent with AI, and collects the promising ones in a lead inbox where you track them from new to won.",
  },
  {
    q: "Is it free?",
    a: "LeadGrep is open source under AGPL-3.0 and free to self-host. You pay only for the services you connect: an AI key (Gemini or OpenAI) for scoring and replies, and a SocialCrawl key for the paid sources. Hacker News needs no key.",
  },
  {
    q: "Does it post or reply for me?",
    a: "No. LeadGrep only reads public posts. It can draft a reply, which you edit, copy and post yourself.",
  },
  {
    q: "Which platforms does it search?",
    a: "Reddit, LinkedIn, X, Hacker News, Threads, Bluesky, Quora and Stack Overflow. Hacker News uses its official API; the others run through one SocialCrawl key, and X and Reddit can use TwexAPI or redditapis.com instead.",
  },
  {
    q: "How is buying intent scored?",
    a: "Each new post is sent with your product description to the AI model you configure. It returns a score from 1 to 10, a category, a short reason, pain points and buying signals. Posts judged irrelevant or below the minimum score are left out of the inbox.",
  },
  {
    q: "How often does it check for new posts?",
    a: "Each monitor runs on its own schedule, from every 15 minutes to once a day, or whenever you click Run now. A backfill can look back 7, 14 or 30 days.",
  },
  {
    q: "Where is my data stored?",
    a: "In your own PostgreSQL database. Source and AI keys are encrypted with AES-256-GCM and are never sent back to the browser.",
  },
  {
    q: "Can my team use it?",
    a: "Yes. Workspaces have owner, admin and member roles, and a REST API covers projects, monitors, runs and leads.",
  },
];

function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-slate-200 bg-slate-50/70">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[1fr_1.6fr]">
        <SectionHeading
          eyebrow="FAQ"
          title="Questions, answered"
          body="Anything else? Open an issue on GitHub."
        />
        <div className="space-y-3">
          {FAQS.map((item) => (
            <details
              key={item.q}
              className="group rounded-2xl border border-slate-200 bg-white px-5 shadow-xs open:shadow-md"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown
                  className="size-5 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="pb-5 leading-relaxed text-slate-600">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function ClosingCallToAction() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <div className="relative overflow-hidden rounded-[2rem] bg-linear-to-br from-blue-600 via-blue-700 to-violet-700 px-8 py-16 text-center text-white shadow-2xl shadow-blue-900/20 sm:px-16">
        <div
          aria-hidden
          className="absolute -top-24 -right-24 size-72 rounded-full bg-orange-400/30 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-24 -left-24 size-72 rounded-full bg-sky-300/30 blur-3xl"
        />
        <div className="relative">
          <h2 className="mx-auto max-w-2xl text-3xl font-bold text-balance sm:text-5xl">
            Stop searching. Start replying.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-blue-100">
            Describe your product, pick what to watch, and let the first scored leads come to you.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              className="h-12 rounded-xl bg-white px-6 text-base text-blue-700 hover:bg-blue-50"
            >
              <Link href="/sign-up">
                Create your account <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-12 rounded-xl border-white/30 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white"
            >
              <a href={REPOSITORY_URL}>
                <Code2 aria-hidden /> Self-host it
              </a>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
