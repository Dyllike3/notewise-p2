import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { authenticatedUser } from "../../../../../../../src/auth/server";
import { uuid } from "../../../../../../../src/projects/http";
export const metadata = { title: "Summary source · NoteWise" };
export default async function SourcePage({ params }: { params: Promise<{ projectId: string; kind: string; sourceId: string }> }) {
  const user = await authenticatedUser(); if (!user) redirect("/login");
  const { projectId, kind, sourceId } = await params;
  if (!uuid.test(projectId) || !uuid.test(sourceId) || !["record", "capture"].includes(kind)) notFound();
  const query = user.client.from(kind === "record" ? "records" : "captures")
    .select(kind === "record" ? "title,body,version" : "raw_text")
    .eq("owner_id", user.id).eq("project_id", projectId).eq("id", sourceId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("Unable to read this source. Return to Summary and try again.");
  if (!data) notFound();
  const source = data as unknown as { title?: string; body?: string; version?: number; raw_text?: string };
  return <main className="workspace-width page"><Link className="back-link" href={`/projects/${projectId}/summary`}>← Back to Summary</Link>
    <h1>{kind === "record" ? "Record source" : "Original Capture"}</h1>
    {kind === "record" && <p className="description">Current saved version {source.version}. Compare it with the cited version; refresh Summary if evidence has changed.</p>}
    <section className="surface inset summary-result" aria-label="Source document">{source.title && <h2>{source.title}</h2>}
      <p className="raw-text" aria-label="Source text">{kind === "record" ? source.body : source.raw_text}</p></section>
  </main>;
}
