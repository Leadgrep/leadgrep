import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { MonitorForm } from "@/components/monitors/monitor-form";
import { getMonitorFormOptions } from "@/server/providers";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "New monitor" };

export default async function NewMonitorPage({
  params,
  searchParams,
}: PageProps<"/w/[slug]/monitors/new">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { workspace, services } = await requireWorkspace(slug);
  const options = await getMonitorFormOptions(services, workspace.id);
  const onboarding = query.onboarding === "1";

  return (
    <>
      <PageHeader
        title={onboarding ? "Create your first monitor" : "New monitor"}
        description={
          onboarding
            ? "Step 3 of 3. Choose the phrases people use when they need a product like yours."
            : "Choose what to search for and where."
        }
      />
      {options.projects.length === 0 ? (
        <EmptyState title="Create a project first">
          <Link className="underline" href={`/w/${slug}/projects/new`}>
            New project
          </Link>
        </EmptyState>
      ) : (
        <MonitorForm
          workspaceId={workspace.id}
          slug={slug}
          options={options}
          defaultProjectId={typeof query.projectId === "string" ? query.projectId : undefined}
          onboarding={onboarding}
        />
      )}
    </>
  );
}
