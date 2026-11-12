import ProjectWorkspace from "../../../src/components/project-workspace";

export const metadata = { title: "Project workspace · NoteWise" };

export default async function WorkspacePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectWorkspace key={projectId} projectId={projectId} />;
}
