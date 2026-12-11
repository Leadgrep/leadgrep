import { Menu } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export const REPOSITORY_URL = "https://github.com/Leadgrep/leadgrep";

const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#sources", label: "Sources" },
  { href: "/#compare", label: "Compare" },
  { href: "/#faq", label: "FAQ" },
];

const linkClass =
  "rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-card hover:text-foreground";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <Link href="/" aria-label="LeadGrep home" className="rounded-lg">
          <Logo className="text-lg" />
        </Link>
        <nav
          className="hidden items-center gap-0.5 rounded-full border border-border bg-card/60 p-1 lg:flex"
          aria-label="Main"
        >
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className={linkClass}>
              {item.label}
            </a>
          ))}
          <a href={REPOSITORY_URL} className={linkClass}>
            GitHub
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/sign-in" className={`${linkClass} hidden sm:block`}>
            Sign in
          </Link>
          <Button asChild className="h-9 rounded-md px-4">
            <Link href="/sign-up">Get started</Link>
          </Button>
          {/* Small screens: the same links in a disclosure menu (no JavaScript needed). */}
          <details className="group relative lg:hidden">
            <summary
              className="grid size-10 cursor-pointer list-none place-items-center rounded-md border border-border bg-card text-foreground [&::-webkit-details-marker]:hidden"
              aria-label="Menu"
            >
              <Menu className="size-5" aria-hidden />
            </summary>
            <div className="absolute right-0 mt-2 flex w-56 flex-col rounded-xl border border-border bg-popover p-2 shadow-xl shadow-black/50">
              {NAV.map((item) => (
                <a key={item.href} href={item.href} className={linkClass}>
                  {item.label}
                </a>
              ))}
              <a href={REPOSITORY_URL} className={linkClass}>
                GitHub
              </a>
              <Link href="/sign-in" className={linkClass}>
                Sign in
              </Link>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#features", label: "Features" },
      { href: "/#how-it-works", label: "How it works" },
      { href: "/#sources", label: "Sources" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "Open source",
    links: [
      { href: REPOSITORY_URL, label: "GitHub" },
      { href: `${REPOSITORY_URL}/blob/main/docs/deployment.md`, label: "Self-hosting guide" },
      { href: `${REPOSITORY_URL}/blob/main/CHANGELOG.md`, label: "Changelog" },
      { href: `${REPOSITORY_URL}/releases`, label: "Releases" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/sign-in", label: "Sign in" },
      { href: "/sign-up", label: "Create an account" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div className="max-w-xs space-y-3">
          <Logo className="text-lg" />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Find people describing the problems your product solves, scored for buying intent. Open
            source under AGPL-3.0.
          </p>
        </div>
        {FOOTER_COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-sm font-semibold text-foreground">{column.title}</p>
            <ul className="mt-3 space-y-2">
              {column.links.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-primary"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-6 py-6 text-xs text-muted-foreground">
          LeadGrep · open source under AGPL-3.0 · reads public posts only and never posts for you.
        </p>
      </div>
    </footer>
  );
}
