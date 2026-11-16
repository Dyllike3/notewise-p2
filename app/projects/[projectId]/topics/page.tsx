import { requirePageUser } from "../../../../src/auth/server";
import { WorkspaceSession } from "../../../../src/components/workspace-session";
import { TopicManagement } from "../../../../src/components/topic-management";
export const metadata = { title: "Topics · NoteWise" };
export default async function TopicsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requirePageUser(); const { projectId } = await params;
  return <WorkspaceSession key={userId} userId={userId}><TopicManagement projectId={projectId} userId={userId} /></WorkspaceSession>;
}
