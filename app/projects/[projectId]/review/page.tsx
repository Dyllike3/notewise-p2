import { requirePageUser } from "../../../../src/auth/server";
import { WorkspaceSession } from "../../../../src/components/workspace-session";
import { ProjectReview } from "../../../../src/components/project-review";
export const metadata = { title: "Review · NoteWise" };
export default async function ReviewPage({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ run?: string }>;
}) {
  const userId = await requirePageUser();
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  return <WorkspaceSession key={userId} userId={userId}><ProjectReview projectId={projectId} userId={userId} initialRunId={query.run} /></WorkspaceSession>;
}
