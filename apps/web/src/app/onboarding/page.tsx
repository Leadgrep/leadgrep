import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CreateWorkspaceForm } from "@/components/workspace/create-workspace-form";
import { getUserWorkspaces, requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Get started" };

export default function OnboardingPage(props: PageProps<"/onboarding">) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-md">
        <Suspense>
          <Onboarding searchParams={props.searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Onboarding({
  searchParams,
}: {
  searchParams: PageProps<"/onboarding">["searchParams"];
}) {
  const user = await requireUser();
  const [workspaces, { new: addAnother }] = await Promise.all([
    getUserWorkspaces(user.id),
    searchParams,
  ]);
  // Onboarding is for the first workspace; "?new=1" (from the switcher) creates another.
  if (workspaces[0] && !addAnother) redirect(`/w/${workspaces[0].slug}`);
  return <CreateWorkspaceForm firstWorkspace={workspaces.length === 0} />;
}
