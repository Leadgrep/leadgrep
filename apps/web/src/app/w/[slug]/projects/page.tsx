import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ params }: PageProps<"/w/[slug]/projects">) {
  const { slug } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const projects = await services.projects.listProjects(workspace.id, { page: 1, pageSize: 100 });

  return (
    <>
      <PageHeader
        title="Projects"
        description="Each project describes a product. The AI scores posts against it."
        actions={
          can("projects:write") ? (
            <Button asChild>
              <Link href={`/w/${slug}/projects/new`}>New project</Link>
            </Button>
          ) : null
        }
      />
      {projects.items.length === 0 ? (
        <EmptyState title="No projects yet">
          Create a project to describe your product and start monitoring.
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.items.map((project) => (
            <Link key={project.id} href={`/w/${slug}/projects/${project.id}`}>
              <Card className="h-full transition-colors hover:bg-muted/40">
                <CardHeader>
                  <CardTitle>{project.name}</CardTitle>
                  <CardDescription className="line-clamp-2">
                    {project.productDescription ??
                      "No product description yet. Add one for better AI scoring."}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
