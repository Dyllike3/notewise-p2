import { requirePageUser } from "../../../../src/auth/server";
import { OrganizationRuns } from "../../../../src/components/organization-runs";
import { WorkspaceSession } from "../../../../src/components/workspace-session";

export const metadata = { title: "Organize Project · NoteWise" };

export default async function OrganizePage({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ run?: string | string[] }>;
}) {
  const userId = await requirePageUser();
  const { projectId } = await params;
  const { run } = await searchParams;
  return <WorkspaceSession key={userId} userId={userId}>
    <OrganizationRuns projectId={projectId} userId={userId} initialRunId={typeof run === "string" ? run : undefined} />
  </WorkspaceSession>;
}
