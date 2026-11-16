import { requirePageUser } from "../../../../src/auth/server";
import { OrganizationRuns } from "../../../../src/components/organization-runs";
import { WorkspaceSession } from "../../../../src/components/workspace-session";

export const metadata = { title: "Organize Project · NoteWise" };

export default async function OrganizePage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requirePageUser();
  const { projectId } = await params;
  return <WorkspaceSession key={userId} userId={userId}>
    <OrganizationRuns projectId={projectId} userId={userId} />
  </WorkspaceSession>;
}
