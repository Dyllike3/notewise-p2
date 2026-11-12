import { requirePageUser } from "../../../src/auth/server";
import { WorkspaceSession } from "../../../src/components/workspace-session";
import ProjectWorkspace from "../../../src/components/project-workspace";

export const metadata = { title: "Project workspace · NoteWise" };

export default async function WorkspacePage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requirePageUser();
  const { projectId } = await params;
  return <WorkspaceSession key={userId} userId={userId}><ProjectWorkspace key={projectId} projectId={projectId} /></WorkspaceSession>;
}
