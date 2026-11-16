"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { summaryClient } from "../api/summary-client";
import { useWorkspaceData } from "./workspace-data";
import { useReceiptMutation } from "./receipt-mutation";
export type ProjectSummaryClient = typeof summaryClient;
function SummaryWorkspace({ projectId, client }: { projectId: string; client: ProjectSummaryClient }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => client.get(projectId), [client, projectId]);
  const result = useWorkspaceData(load, revision);
  const reload = useCallback(() => setRevision(n => n + 1), []);
  // An acknowledged receipt may describe an older snapshot. Always GET the
  // current, revalidated display instead of rendering the POST response.
  const mutation = useReceiptMutation((_input: null, key: string) => client.refresh(projectId, key), reload);
  const summary = result.data?.data;
  return <main className="workspace-width page summary-page"><Link className="back-link" href={`/projects/${projectId}`}>← Back to Workspace</Link>
    <h1>Project Summary</h1><p className="description">A saved synthesis of your project, with evidence beside each claim.</p>
    <div className="actions summary-toolbar"><button onClick={reload}>Reload saved Summary</button>
      <button className="primary" disabled={mutation.locked || result.state !== "ready"} onClick={() => mutation.submit(null)}>Refresh Summary</button></div>
    <p className="muted">Refresh may call AI. It updates this Summary only; your accepted Records stay unchanged.</p>
    {result.state === "loading" && <p role="status">Reading saved Summary…</p>}
    {result.state === "error" && <p role="alert">{result.message} The last loaded result is retained below.</p>}
    {mutation.busy && <p role="status">Refreshing Summary…</p>}
    {mutation.error && <p role="alert">{mutation.error} Your last saved Summary is preserved.</p>}
    {mutation.result && <p role="status">Summary refresh acknowledged.</p>}
    {mutation.waiting && <p role="status">Waiting for the server retry window. Only saved data will be reloaded.</p>}
    {mutation.pending && !mutation.busy && <button disabled={mutation.waiting} onClick={mutation.retry}>Retry unacknowledged refresh</button>}
    {result.state === "ready" && summary === null && <section className="surface inset summary-result"><h2>No saved Summary yet.</h2><p>Choose Refresh Summary when you want a synthesis of the current project evidence.</p></section>}
    {summary && <section className="surface inset summary-result" aria-label="Saved Summary">
      <p className="muted">Saved {new Date(summary.createdAt).toLocaleString()}</p>
      <p>{summary.coverage.considered} of {summary.coverage.eligible} eligible sources considered.</p>
      {summary.coverage.considered < summary.coverage.eligible && <p className="muted">Partial coverage: the bounded recent window can exclude older or longer sources.</p>}
      {summary.stale ? <p role="status">Project evidence has changed. This Summary is stale; claims with missing or changed evidence are suppressed.</p> : <p className="muted">Current saved evidence snapshot.</p>}
      {!summary.claims.length && <p>Insufficient supported evidence for a saved claim. Add independent project evidence or review existing sources before refreshing.</p>}
      <ol className="summary-claims">{summary.claims.map((claim, index) => <li key={index} className="summary-claim"><p>{claim.text}</p>
        <ul className="summary-evidence">{claim.evidence.map((evidence, position) => {
          const valid = (evidence.source.kind === "capture" || evidence.source.kind === "record") && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(evidence.source.id);
          return <li key={position}>
            {valid ? <Link href={`/projects/${projectId}/summary/sources/${evidence.source.kind}/${evidence.source.id}`}>
              {evidence.source.kind === "record" ? `Record source · version ${evidence.recordVersion}` : "Original Capture source"}</Link> : <p>Source unavailable. This citation cannot be opened.</p>}
            <blockquote className="raw-text">{evidence.excerpt}</blockquote>
          </li>;
        })}</ul></li>)}</ol>
    </section>}
    <p className="summary-help"><Link href="/help/workspace">How Captures, Review and Summary work</Link></p>
  </main>;
}
export function ProjectSummary({ projectId, userId, client = summaryClient }: { projectId: string; userId: string; client?: ProjectSummaryClient }) {
  return <SummaryWorkspace key={`${userId}:${projectId}`} projectId={projectId} client={client} />;
}
