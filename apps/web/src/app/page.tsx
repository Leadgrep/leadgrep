import {
  ArrowRight,
  Filter,
  Inbox,
  KeyRound,
  LockKeyhole,
  type LucideIcon,
  Server,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const REPOSITORY_URL = "https://github.com/Leadgrep/leadgrep";

const STEPS = [
  {
    title: "Describe your product",
    body: "What it does, who it's for and the problems it solves. This is what the AI judges every post against.",
  },
  {
    title: "Choose what to watch",
    body: "Phrases people use when they need you, like “alternative to” or “recommend a”, plus words to always skip.",
  },
  {
    title: "Work the inbox",
    body: "Matching posts are scored for buying intent, deduplicated and collected in one place, highest intent first.",
  },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Sparkles,
    title: "Intent scored 1–10",
    body: "Every post gets a score, a category and a one-line reason. Low-intent noise never reaches the inbox.",
  },
  {
    icon: KeyRound,
    title: "Your own AI key",
    body: "Bring a Gemini or OpenAI key. Requests go straight from your server to the provider.",
  },
  {
    icon: Filter,
    title: "Precise matching",
    body: "Exact phrases, exclusions and boolean queries with AND, OR, NOT and parentheses.",
  },
  {
    icon: Inbox,
    title: "One lead pipeline",
    body: "Filter by score, status and project. Move leads from new to contacted to won, with history.",
  },
  {
    icon: LockKeyhole,
    title: "Encrypted credentials",
    body: "Source credentials are encrypted with AES-256-GCM and never sent back to the browser.",
  },
  {
    icon: Server,
    title: "Self-hosted, open source",
    body: "AGPL-3.0. Your leads, keys and data stay on infrastructure you control.",
  },
];

const SOURCES = [
  { name: "Hacker News", available: true },
  { name: "Reddit", available: true },
  { name: "X", available: true },
  { name: "LinkedIn", available: true },
  { name: "Threads", available: true },
  { name: "Bluesky", available: true },
  { name: "Quora", available: true },
  { name: "Stack Overflow", available: true },
];

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Hero />
        <InboxIllustration />
        <HowItWorks />
        <Features />
        <Sources />
        <ClosingCallToAction />
      </main>
      <SiteFooter />
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="font-semibold tracking-tight">
          LeadGrep
        </Link>
        <nav className="flex items-center gap-1 text-sm" aria-label="Main">
          <a
            href="#how-it-works"
            className="hidden rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:block"
          >
            How it works
          </a>
          <a
            href="#features"
            className="hidden rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:block"
          >
            Features
          </a>
          <a
            href={REPOSITORY_URL}
            className="hidden rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:block"
          >
            GitHub
          </a>
          <Link
            href="/sign-in"
            className="rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            Sign in
          </Link>
          <Button size="sm" asChild className="ml-1">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="mx-auto max-w-3xl px-6 pt-24 pb-16 text-center sm:pt-32">
      <a
        href={REPOSITORY_URL}
        className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
        Open source · AGPL-3.0 · Self-hosted
      </a>
      <h1 className="mt-8 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
        Find buyers in conversations already happening.
      </h1>
      <p className="mx-auto mt-6 max-w-xl text-lg text-pretty text-muted-foreground">
        LeadGrep watches public discussions for the problems your product solves, scores buying
        intent with AI, and puts the people worth talking to in one inbox.
      </p>
      <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Button size="lg" asChild>
          <Link href="/sign-up">
            Get started <ArrowRight aria-hidden />
          </Link>
        </Button>
        <Button size="lg" variant="outline" asChild>
          <a href={REPOSITORY_URL}>View on GitHub</a>
        </Button>
      </div>
    </section>
  );
}

/** A drawing of the lead inbox (sample rows, not real leads). */
function InboxIllustration() {
  const rows = [
    {
      score: 9,
      category: "Seeking a solution",
      text: "Any recommendations for a simple CRM? We've outgrown spreadsheets but everything else feels huge.",
    },
    {
      score: 8,
      category: "Comparing alternatives",
      text: "Looking for an alternative to our current tool. Pricing doubled and support is gone.",
    },
    {
      score: 6,
      category: "Describing a pain",
      text: "We lose track of customer conversations every time someone on the team leaves.",
    },
  ];
  return (
    <section className="mx-auto max-w-4xl px-6 pb-24" aria-label="Lead inbox illustration">
      <figure className="rounded-2xl border border-border bg-muted/40 p-2 shadow-sm">
        <div className="overflow-hidden rounded-xl border border-border bg-background">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <span className="text-sm font-medium">Lead inbox</span>
            <span className="text-xs text-muted-foreground">Highest intent first</span>
          </div>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.score} className="flex items-start gap-4 px-5 py-4">
                <span
                  className={
                    row.score >= 8
                      ? "flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-sm font-semibold text-emerald-700 tabular-nums dark:text-emerald-400"
                      : "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold tabular-nums"
                  }
                >
                  {row.score}
                </span>
                <div className="min-w-0 space-y-1 text-left">
                  <p className="text-sm">{row.text}</p>
                  <p className="text-xs text-muted-foreground">{row.category}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <figcaption className="px-3 pt-2 pb-1 text-center text-xs text-muted-foreground">
          Illustration with sample posts.
        </figcaption>
      </figure>
    </section>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-medium text-muted-foreground">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance">{title}</h2>
    </div>
  );
}

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 border-t border-border/60">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <SectionHeading
          eyebrow="How it works"
          title="From keywords to conversations in three steps."
        />
        <ol className="mt-14 grid gap-10 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="font-mono text-sm text-muted-foreground">0{index + 1}</span>
              <h3 className="mt-3 font-medium">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-t border-border/60">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <SectionHeading eyebrow="Features" title="Signal over noise, on your own infrastructure." />
        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-background p-8">
              <Icon className="size-5 text-muted-foreground" aria-hidden />
              <h3 className="mt-5 font-medium">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Sources() {
  return (
    <section className="border-t border-border/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-16 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-medium">Sources</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hacker News and X are live today. More sources are being built in the open.
          </p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {SOURCES.map((source) => (
            <li
              key={source.name}
              className={
                source.available
                  ? "inline-flex items-center gap-2 rounded-full border border-foreground/20 px-3 py-1 text-sm"
                  : "inline-flex items-center gap-2 rounded-full border border-dashed border-foreground/15 px-3 py-1 text-sm text-muted-foreground"
              }
            >
              {source.available ? (
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
              ) : null}
              {source.name}
              {source.available ? (
                <span className="sr-only"> (live)</span>
              ) : (
                <span className="text-xs text-muted-foreground/70">soon</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ClosingCallToAction() {
  return (
    <section className="border-t border-border/60">
      <div className="mx-auto max-w-3xl px-6 py-24 text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-balance">
          Stop searching. Start replying.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-balance text-muted-foreground">
          Create an account on this instance, or run your own from the repository.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button size="lg" asChild>
            <Link href="/sign-up">
              Get started <ArrowRight aria-hidden />
            </Link>
          </Button>
          <Button size="lg" variant="ghost" asChild>
            <a href={REPOSITORY_URL}>Self-host it</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>LeadGrep · open source under AGPL-3.0</span>
        <a href={REPOSITORY_URL} className="transition-colors hover:text-foreground">
          GitHub
        </a>
      </div>
    </footer>
  );
}
