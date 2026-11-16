import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { authenticatedUser } from "../../../../../src/auth/server";
import { uuid } from "../../../../../src/projects/http";
import { captureFromRow, fields } from "../../../../../src/captures/data";
import { hintLabels, typeLabels } from "../../../../../src/workspace-fields";

export const metadata = { title: "Original capture · NoteWise" };

export default async function CapturePage({ params }: {
  params: Promise<{ projectId: string; captureId: string }>;
}) {
  const user = await authenticatedUser();
  if (!user) redirect("/login");
  const { projectId, captureId } = await params;
  if (!uuid.test(projectId) || !uuid.test(captureId)) notFound();
  const { data, error } = await user.client.from("captures").select(fields).eq("owner_id", user.id)
    .eq("project_id", projectId).eq("id", captureId).maybeSingle();
  if (error) throw new Error("Unable to load the original capture.");
  if (!data) notFound();
  const capture = captureFromRow(data);
  return <main className="workspace-width page">
    <Link className="back-link" href={`/projects/${projectId}/overview`}>Back to Overview</Link>
    <h1>Original capture</h1>
    <p className="description">Your original wording is preserved. Reviewing or editing a record does not change this capture.</p>
    <section className="surface inset overview-results" aria-label="Capture source">
      <p className="entry-meta">{hintLabels[capture.hintMode]}{capture.typeHint && ` · ${typeLabels[capture.typeHint]}`}</p>
      <p className="raw-text" aria-label="Original capture text">{capture.rawText}</p>
    </section>
  </main>;
}
