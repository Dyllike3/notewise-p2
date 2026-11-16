"use client";
import { runClient } from "../api/run-client";
import { topicClient } from "../api/topic-client";
import { summaryClient } from "../api/summary-client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { OverviewRecord } from "../types/api";
import { allPages, useWorkspaceData } from "./workspace-data";
import { ProposalReview } from "./proposal-review";
import { useReceiptMutation } from "./receipt-mutation";

export const reviewClient = { runs: runClient, topics: topicClient, overview: summaryClient.overview };
export type ProjectReviewClient = typeof reviewClient;
type Base = { runs: Awaited<ReturnType<typeof runClient.list>>["data"]; catalog: Awaited<ReturnType<typeof topicClient.list>>["data"]; records: OverviewRecord[] };

function Reevaluate({ record, client, refresh, openRun, ready }: { record: OverviewRecord; client: ProjectReviewClient;
  refresh: () => void; openRun: (id: string) => void; ready: boolean }) {
  const mutation = useReceiptMutation((input: { expectedVersion: number }, key: string) =>
    client.runs.reevaluate(record.projectId, record.id, input, key), refresh);
  return <li className="entry"><h3>{record.title}</h3><p className="raw-text">{record.body}</p>
    {record.typeLocked && <p className="muted">Type is locked; re-evaluation will preserve it.</p>}
    <button disabled={mutation.locked || !ready} onClick={() => mutation.submit({ expectedVersion: record.version })}>Re-evaluate {record.title}</button>
    {mutation.result && (mutation.result.value.data.proposalId === null ? <p role="status">No supported change.</p> :
      <button onClick={() => openRun(mutation.result!.value.data.runId)}>Review proposed change</button>)}
    {mutation.error && <p role="alert">{mutation.error}</p>}
    {mutation.busy && <p role="status">Re-evaluating this Record…</p>}
    {mutation.waiting && <p role="status">Wait for the server retry window before another action.</p>}
    {mutation.pending && !mutation.busy && <button disabled={mutation.waiting} onClick={mutation.retry}>Retry unacknowledged re-evaluation</button>}
  </li>;
}

function RunReview({ projectId, runId, base, client, refreshBase, ready }: { projectId: string; runId: string; base: Base;
  client: ProjectReviewClient; refreshBase: () => void; ready: boolean }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    const [detail, proposals] = await Promise.all([client.runs.get(projectId, runId),
      allPages(cursor => client.runs.proposals(projectId, runId, { cursor }))]);
    return { run: detail.data, proposals };
  }, [client, projectId, runId]);
  const result = useWorkspaceData(load, revision);
  const refresh = useCallback(() => { setRevision(n => n + 1); refreshBase(); }, [refreshBase]);
  return <section className="review-run" aria-label="Saved review">
    {result.state === "loading" && <p role="status">Reading saved proposals…</p>}
    {result.state === "error" && <div><p role="alert">{result.message}</p><button onClick={refresh}>Reload saved review</button></div>}
    {result.data && <>
      <p className="muted">Generation: {result.data.run.generation}. Pending decisions remain available independently of generation.</p>
      {!result.data.proposals.length && <p>No saved proposals for this run.</p>}
      <div className="card-list">{result.data.proposals.map(proposal => <ProposalReview key={proposal.id} projectId={projectId} runId={runId}
        proposal={proposal} catalog={base.catalog} current={proposal.kind === "update" ? base.records.find(record => record.id === proposal.recordId) : undefined}
        client={client} refresh={refresh} ready={ready && result.state === "ready"} />)}</div>
    </>}
  </section>;
}

function ReviewContents({ projectId, base, client, initialRunId, refreshBase, ready }: { projectId: string; base: Base;
  client: ProjectReviewClient; initialRunId?: string; refreshBase: () => void; ready: boolean }) {
  const [runId, setRunId] = useState(initialRunId ?? base.runs[0]?.id ?? "");
  useEffect(() => {
    if (!runId) return;
    const url = new URL(window.location.href); url.searchParams.set("run", runId);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [runId]);
  return <>
    <p className="muted">Topic catalog version {base.catalog.version}</p>
    <label className="review-run-picker">Saved organization<select value={runId} onChange={event => setRunId(event.target.value)}>
      <option value="">Choose a run</option>{!base.runs.some(run => run.id === runId) && runId && <option value={runId}>Linked run</option>}
      {base.runs.map(run => <option value={run.id} key={run.id}>{run.mode} · {new Date(run.createdAt).toLocaleString()} · {run.pendingProposals} pending</option>)}</select></label>
    {runId ? <RunReview key={runId} projectId={projectId} runId={runId} base={base} client={client} refreshBase={refreshBase} ready={ready} /> : <p>No saved runs yet.</p>}
    <section className="surface inset review-unresolved" aria-label="Unresolved records"><h2 className="section-title">Unresolved records</h2>
      <p className="muted">Re-evaluate one Record using recent accepted context. This may call AI; no change is applied without review.</p>
      <ul className="card-list">{base.records.filter(record => record.type === "unsorted" || record.topicId === null).map(record =>
        <Reevaluate key={record.id} record={record} client={client} refresh={refreshBase} openRun={setRunId} ready={ready} />)}</ul>
    </section>
  </>;
}

function ReviewWorkspace({ projectId, initialRunId, client }: { projectId: string; initialRunId?: string; client: ProjectReviewClient }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    const [runs, catalog, records] = await Promise.all([allPages(cursor => client.runs.list(projectId, { cursor })),
      client.topics.list(projectId), allPages(cursor => client.overview(projectId, "type", { cursor }))]);
    return { runs, catalog: catalog.data, records };
  }, [client, projectId]);
  const result = useWorkspaceData(load, revision);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  return <main className="workspace-width page"><Link className="back-link" href={`/projects/${projectId}`}>← Back to Workspace</Link>
    <h1>Review project knowledge</h1><p className="description">Compare each proposal with its evidence. Only the changes you accept enter your workspace.</p>
    <div className="actions review-toolbar"><Link className="back-link" href={`/projects/${projectId}/topics`} target="_blank" rel="noopener noreferrer">Manage approved Topics ↗</Link>
      <button onClick={refresh}>Reload evidence and Topics</button></div>
    {result.state === "loading" && <p role="status">Loading review context…</p>}
    {result.state === "error" && <div><p role="alert">{result.message}</p><button onClick={refresh}>Retry loading review</button></div>}
    {result.data && <ReviewContents projectId={projectId} base={result.data} client={client} initialRunId={initialRunId}
      refreshBase={refresh} ready={result.state === "ready"} />}
  </main>;
}

export function ProjectReview({ projectId, userId, initialRunId, client = reviewClient }: {
  projectId: string; userId: string; initialRunId?: string; client?: ProjectReviewClient;
}) {
  return <ReviewWorkspace key={`${userId}:${projectId}`} projectId={projectId} initialRunId={initialRunId} client={client} />;
}
