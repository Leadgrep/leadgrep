"use client";

import { cn } from "cn";
import { Gauge, Inbox, KeyRound, Radar, FolderKanban, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createLeadGrepAuthClient } from "@leadgrep/auth/client";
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
    <div className="flex h-full flex-col gap-6 p-4" onClick={closeMenuAfterLink}>
      <Link href={base} className="px-2 text-lg font-semibold tracking-tight">
        LeadGrep
      </Link>
      <label className="space-y-1 px-1">
        <span className="sr-only">Workspace</span>
        <select
          className={selectClassName}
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
      <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={`${base}${href}`}
            aria-current={isActive(href) ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              isActive(href) && "bg-muted font-medium text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
      <div className="space-y-2 border-t pt-4 px-1">
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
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
