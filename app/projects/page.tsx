import { requirePageUser } from "../../src/auth/server";
import ProjectsDashboard from "../../src/components/projects-dashboard";
import { WorkspaceSession } from "../../src/components/workspace-session";

export default async function ProjectsPage() {
  const userId = await requirePageUser();
  return <WorkspaceSession key={userId} userId={userId}><ProjectsDashboard /></WorkspaceSession>;
}
