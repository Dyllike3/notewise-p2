"use client";

import { summaryClient } from "../api/summary-client";
import { topicClient } from "../api/topic-client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { Catalog, Grouping, OverviewRecord } from "../types/api";
import { typeLabels } from "../workspace-fields";
import { errorMessage } from "./workspace-data";

export const overviewClient = { overview: summaryClient.overview, catalog: topicClient.list };
export type OverviewClient = typeof overviewClient;

function RecordCard({ record, topic }: { record: OverviewRecord; topic: string }) {
  return <li className="entry">
    <details id={`record-${record.id}`} className="overview-record">
      <summary>{record.title}</summary>
      <p className="entry-meta">{typeLabels[record.type]} · {topic}{record.typeLocked && " · Type locked"}
        {record.type === "task" && (record.taskDone ? " · Completed" : " · Not completed")}</p>
      <p className="raw-text">{record.body}</p>
      {record.topicId === null && record.topic && <p className="muted">Legacy label: {record.topic}</p>}
      {record.sourceExcerpt && <blockquote className="overview-excerpt raw-text">{record.sourceExcerpt}</blockquote>}
      {record.captureId ? <Link className="back-link" href={`/projects/${record.projectId}/captures/${record.captureId}`}>
        View original capture
      </Link> : <p className="muted">No original capture linked.</p>}
    </details>
  </li>;
}

function OverviewPages({ projectId, groupBy, client, reload }: {
  projectId: string; groupBy: Grouping; client: OverviewClient; reload: () => void;
}) {
  const [rows, setRows] = useState<OverviewRecord[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const busy = useRef(true);
  const lifecycle = useRef({ active: false });
  const headingId = useId();

  useEffect(() => {
    const request = { active: true };
    lifecycle.current = request;
    async function load() {
      try {
        const [page, topics] = await Promise.all([client.overview(projectId, groupBy), client.catalog(projectId)]);
        if (!request.active) return;
        setRows([...new Map(page.data.map(row => [row.id, row])).values()]);
        setCursor(page.nextCursor);
        setCatalog(topics.data);
      } catch (cause) {
        if (request.active) setError(errorMessage(cause, "Unable to load records. Try again."));
      } finally {
        if (request.active) { setLoading(false); busy.current = false; }
      }
    }
    void load();
    return () => { request.active = false; };
  }, [client, projectId, groupBy]);

  async function more() {
    if (busy.current || cursor === null) return;
    busy.current = true;
    setLoading(true);
    setError("");
    const request = lifecycle.current;
    try {
      const page = await client.overview(projectId, groupBy, { cursor });
      if (!request.active) return;
      if (page.nextCursor === cursor) throw new Error("The page did not advance.");
      setRows(previous => [...new Map([...previous, ...page.data].map(row => [row.id, row])).values()]);
      setCursor(page.nextCursor);
    } catch (cause) {
      if (request.active) setError(errorMessage(cause, "Unable to load more records. Your loaded records are still here."));
    } finally {
      if (request.active) { setLoading(false); busy.current = false; }
    }
  }

  const groups = new Map<string | null, OverviewRecord[]>();
  for (const row of rows) {
    const key = groupBy === "type" ? row.type : row.topicId;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const orderedKeys = groupBy === "type" ? Object.keys(typeLabels) :
    [...(catalog?.topics.map(topic => topic.id) ?? []), ...[...groups.keys()].filter(key =>
      key !== null && !catalog?.topics.some(topic => topic.id === key)), null];

  return <section aria-label="Accepted records" className="overview-results" aria-busy={loading}>
    <p role="status">{loading ? (catalog ? "Loading more records…" : "Loading records…") : catalog &&
      (cursor ? `Showing ${rows.length} record${rows.length === 1 ? "" : "s"}. More records available.` :
        `All ${rows.length} record${rows.length === 1 ? "" : "s"} loaded.`)}</p>
    {error && <div className="overview-error"><p role="alert">{error}</p>
      <button type="button" onClick={catalog ? more : reload}>Retry loading records</button></div>}
    {catalog && !rows.length && !loading && <div className="surface empty"><p>No records yet.</p>
      <p className="muted">Accept a reviewed suggestion or create a manual record in the Workspace.</p></div>}
    <div className="overview-groups">{orderedKeys.map(key => {
      const records = groups.get(key);
      if (!records?.length) return null;
      const label = groupBy === "type" ? typeLabels[key as keyof typeof typeLabels] :
        key === null ? "Unassigned" : catalog?.topics.find(topic => topic.id === key)?.name ?? "Unavailable Topic";
      const id = `${headingId}-${key ?? "unassigned"}`;
      return <section className="surface inset" key={key ?? "unassigned"} aria-labelledby={id}>
        <h2 className="section-title" id={id}>{label}<span className="overview-count" aria-hidden="true">{records.length}</span></h2>
        <ul className="card-list">{records.map(record => <RecordCard key={record.id} record={record}
          topic={record.topicId === null ? "Unassigned" : catalog?.topics.find(topic => topic.id === record.topicId)?.name ?? "Unavailable Topic"} />)}</ul>
      </section>;
    })}</div>
    {catalog && cursor && !error && <button type="button" disabled={loading} onClick={more}>Load more records</button>}
  </section>;
}

export function ProjectOverview({ projectId, client = overviewClient }: { projectId: string; client?: OverviewClient }) {
  const [groupBy, setGroupBy] = useState<Grouping>("type");
  const [revision, setRevision] = useState(0);
  return <main className="workspace-width page">
    <Link className="back-link" href={`/projects/${projectId}`}>← Back to Workspace</Link>
    <h1>Project Overview</h1>
    <p className="description">Your accepted records, organized by role or subject. Open a title to read the record and its source.</p>
    <div className="overview-toolbar">
      <div className="actions" role="group" aria-label="Group records">
        <button type="button" aria-pressed={groupBy === "type"} onClick={() => setGroupBy("type")}>Group by Type</button>
        <button type="button" aria-pressed={groupBy === "topic"} onClick={() => setGroupBy("topic")}>Group by Topic</button>
      </div>
      <button type="button" onClick={() => setRevision(n => n + 1)}>Reload records</button>
    </div>
    <OverviewPages key={`${projectId}:${groupBy}:${revision}`} projectId={projectId} groupBy={groupBy}
      client={client} reload={() => setRevision(n => n + 1)} />
  </main>;
}
