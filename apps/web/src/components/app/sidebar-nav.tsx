"use client";

import { cn } from "cn";
import { Gauge, Inbox, KeyRound, Radar, FolderKanban, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createLeadGrepAuthClient } from "@leadgrep/auth/client";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { selectClassName } from "./field";

const NAV = [
  { href: "", label: "Overview", icon: Gauge },
  { href: "/leads", label: "Lead inbox", icon: Inbox },
  { href: "/monitors", label: "Monitors", icon: Radar },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/settings/providers", label: "Providers", icon: KeyRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function SidebarNav({
  slug,
  workspaces,
  user,
}: {
  slug: string;
  workspaces: { slug: string; name: string }[];
  user: { name: string; email: string };
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const base = `/w/${slug}`;

  const isActive = (href: string) => {
    const target = `${base}${href}`;
    if (href === "" || href === "/settings") return pathname === target;
    return pathname === target || pathname.startsWith(`${target}/`);
  };

  async function signOut() {
    setSigningOut(true);
    await createLeadGrepAuthClient().signOut();
    router.push("/sign-in");
    router.refresh();
  }

  // On small screens this nav sits in a <details> menu (see the workspace layout): following a link
  // closes it, so the new page isn't hidden behind the open menu. Link activation by keyboard also
  // fires "click".
  function closeMenuAfterLink(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("a")) {
      event.currentTarget.closest("details")?.removeAttribute("open");
    }
  }

  return (
    <div className="flex h-full flex-col gap-5 p-4" onClick={closeMenuAfterLink}>
      <Link href={base} className="hidden rounded-lg px-2 pt-1 md:block" aria-label="Overview">
        <Logo className="text-lg" />
      </Link>
      <label className="space-y-1.5 px-1">
        <span className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Workspace
        </span>
        <select
          className={cn(selectClassName, "h-9 bg-card font-medium shadow-xs")}
          value={slug}
          onChange={(event) => {
            if (event.target.value === "__new") router.push("/onboarding?new=1");
            else router.push(`/w/${event.target.value}`);
          }}
        >
          {workspaces.map((workspace) => (
            <option key={workspace.slug} value={workspace.slug}>
              {workspace.name}
            </option>
          ))}
          <option value="__new">+ New workspace</option>
        </select>
      </label>
      <nav className="flex flex-1 flex-col gap-0.5" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={`${base}${href}`}
            aria-current={isActive(href) ? "page" : undefined}
            className={cn(
              "group/nav flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition-colors duration-150 hover:bg-muted hover:text-foreground dark:text-slate-300",
              isActive(href) &&
                "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon
              className={cn(
                "size-4 text-slate-400 transition-colors group-hover/nav:text-foreground",
                isActive(href) && "text-sidebar-primary group-hover/nav:text-sidebar-primary",
              )}
              aria-hidden
            />
            {label}
          </Link>
        ))}
      </nav>
      <div className="space-y-3 border-t px-1 pt-4">
        <div className="flex min-w-0 items-center gap-2.5 text-sm">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-linear-to-br from-blue-500 to-violet-500 text-xs font-semibold text-white"
          >
            {(user.name || user.email).charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={signOut}
          disabled={signingOut}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </div>
  );
}
