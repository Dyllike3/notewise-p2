import { requirePageUser } from "../../../../src/auth/server";
import { WorkspaceSession } from "../../../../src/components/workspace-session";
import { ProjectSummary } from "../../../../src/components/project-summary";
export const metadata = { title: "Summary · NoteWise" };
export default async function SummaryPage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requirePageUser(); const { projectId } = await params;
  return <WorkspaceSession key={userId} userId={userId}><ProjectSummary projectId={projectId} userId={userId} /></WorkspaceSession>;
}
