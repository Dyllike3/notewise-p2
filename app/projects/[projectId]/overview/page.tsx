import { requirePageUser } from "../../../../src/auth/server";
import { ProjectOverview } from "../../../../src/components/project-overview";
import { WorkspaceSession } from "../../../../src/components/workspace-session";

export const metadata = { title: "Project Overview · NoteWise" };

export default async function OverviewPage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requirePageUser();
  const { projectId } = await params;
  return <WorkspaceSession key={userId} userId={userId}>
    <ProjectOverview key={projectId} projectId={projectId} />
  </WorkspaceSession>;
}
