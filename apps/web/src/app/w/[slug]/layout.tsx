import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { SidebarNav } from "@/components/app/sidebar-nav";
import { requireWorkspace } from "@/server/session";

export default function WorkspaceLayout({ children, params }: LayoutProps<"/w/[slug]">) {
  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      {/* Small screens: the same navigation in a collapsible menu. */}
      <details className="sticky top-0 z-30 border-b bg-sidebar/90 backdrop-blur-xl md:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 [&::-webkit-details-marker]:hidden">
          <Logo />
          <span className="rounded-lg border bg-card px-3 py-1.5 text-sm font-medium">Menu</span>
        </summary>
        <Suspense>
          <Sidebar params={params} />
        </Suspense>
      </details>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-sidebar-border bg-sidebar md:block">
        <Suspense
          fallback={
            <div className="p-6">
              <Logo className="text-lg" />
            </div>
          }
        >
          <Sidebar params={params} />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-10">{children}</div>
      </div>
    </div>
  );
}

async function Sidebar({ params }: { params: LayoutProps<"/w/[slug]">["params"] }) {
  const { slug } = await params;
  const { workspaces, user } = await requireWorkspace(slug);
  return (
    <SidebarNav
      slug={slug}
      workspaces={workspaces.map(({ slug, name }) => ({ slug, name }))}
      user={{ name: user.name, email: user.email }}
    />
  );
}
