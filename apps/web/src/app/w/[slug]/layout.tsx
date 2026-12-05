import { Suspense } from "react";
import { SidebarNav } from "@/components/app/sidebar-nav";
import { requireWorkspace } from "@/server/session";

export default function WorkspaceLayout({ children, params }: LayoutProps<"/w/[slug]">) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Small screens: the same navigation in a collapsible menu. */}
      <details className="border-b md:hidden">
        <summary className="cursor-pointer px-6 py-3 font-semibold">LeadGrep · Menu</summary>
        <Suspense>
          <Sidebar params={params} />
        </Suspense>
      </details>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r bg-muted/30 md:block">
        <Suspense fallback={<div className="p-6 text-lg font-semibold">LeadGrep</div>}>
          <Sidebar params={params} />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1 px-6 py-8 lg:px-10">{children}</div>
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
