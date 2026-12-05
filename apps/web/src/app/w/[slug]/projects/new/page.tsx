import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({
  params,
  searchParams,
}: PageProps<"/w/[slug]/projects/new">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { workspace } = await requireWorkspace(slug);
  const onboarding = query.onboarding === "1";
  return (
    <>
      <PageHeader
        title={onboarding ? "Describe your product" : "New project"}
        description={
          onboarding
            ? "Step 2 of 3. The more specific you are, the better LeadGrep can tell real buyers from noise."
            : "Describe the product you want to find leads for."
        }
      />
      <ProjectForm workspaceId={workspace.id} slug={slug} onboarding={onboarding} />
    </>
  );
}
