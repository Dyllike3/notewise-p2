"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type KeyboardEvent } from "react";
import { useWorkspaceClient } from "./workspace-context";
import { allPages, useProjects, useWorkspaceData } from "./workspace-data";
import { OrganizeCapture } from "./organize-capture";
import { ReviewEditor } from "./review-editor";
import QuickCapture from "./quick-capture";
import { hintLabels, typeLabels } from "../workspace-fields";

function Records({ projectId, added }: { projectId: string; added: number }) {
  const [revision, setRevision] = useState(0);
  const workspaceClient = useWorkspaceClient();
  const load = useCallback(() => allPages(cursor =>
    workspaceClient.listRecords({ path: { projectId }, query: { cursor } })), [projectId, workspaceClient]);
  const records = useWorkspaceData(load, revision + added);
  if (records.state === "loading") return <p role="status">Loading records…</p>;
  if (records.state === "error") return <><p role="alert">{records.message}</p><button onClick={() => setRevision(n => n + 1)}>Retry</button></>;
  if (!records.data.length) return <div className="empty"><span aria-hidden="true" className="folder-icon" /><p>No records yet.</p></div>;
  return <ul className="card-list">{records.data.map(record =>
    <li className="entry" key={record.id}>
      <p className="entry-meta">{typeLabels[record.type]} · {record.topic ?? "Unknown Topic"}</p>
      <h3>{record.title}</h3><p className="raw-text">{record.body}</p>
    </li>)}</ul>;
}

function CaptureHistory({ projectId, revision }: { projectId: string; revision: number }) {
  const [retry, setRetry] = useState(0);
  const workspaceClient = useWorkspaceClient();
  const load = useCallback(() => allPages(cursor =>
    workspaceClient.listCaptures({ path: { projectId }, query: { cursor } })), [projectId, workspaceClient]);
  const captures = useWorkspaceData(load, revision + retry);
  if (captures.state === "loading") return <p role="status">Loading captures…</p>;
  if (captures.state === "error") return <><p role="alert">{captures.message}</p><button onClick={() => setRetry(n => n + 1)}>Retry</button></>;
  if (!captures.data.length) return <div className="empty"><p>No captures yet.</p></div>;
  return <ol className="card-list">{captures.data.map(capture => (
    <li className="entry" key={capture.id}>
      <div className="entry-meta">
        <time dateTime={capture.createdAt}>{new Date(capture.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
        <span>{hintLabels[capture.hintMode]}{capture.typeHint && " · " + typeLabels[capture.typeHint]}</span>
      </div>
      <p className="raw-text">{capture.rawText}</p>
      <OrganizeCapture source={capture} />
    </li>
  ))}</ol>;
}

const tabs = ["Records", "Capture History"] as const;
type Tab = (typeof tabs)[number];

export default function ProjectWorkspace({ projectId }: { projectId: string }) {
  const [revision, setRevision] = useState(0);
  const projects = useProjects(revision);
  const project = projects.state === "ready" ? projects.data.find(p => p.id === projectId) : undefined;
  const [tab, setTab] = useState<Tab>("Records");
  const [captureRevision, setCaptureRevision] = useState(0);
  const [manual,setManual] = useState(false);
  const [recordRevision,setRecordRevision] = useState(0);
  const tabList = useRef<HTMLDivElement>(null);

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    let next: Tab;
    switch (event.key) {
      case "Home": next = "Records"; break;
      case "End": next = "Capture History"; break;
      case "ArrowLeft":
      case "ArrowRight": next = tab === "Records" ? "Capture History" : "Records"; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    tabList.current?.querySelector<HTMLButtonElement>(`#workspace-tab-${tabs.indexOf(next)}`)?.focus();
  }

  return (
    <main className="workspace-width page">
      <Link className="back-link" href="/projects">← All projects</Link>
      <h1>{project?.name ?? "Project workspace"}</h1>
      {project && <Link className="back-link runs-entry" href={`/projects/${projectId}/organize`}>Organize Project →</Link>}
      {projects.state === "loading" && <p role="status">Loading project…</p>}
      {projects.state === "error" && <><p role="alert">{projects.message}</p><button onClick={() => setRevision(n => n + 1)}>Retry</button></>}
      {projects.state === "ready" && !project && <p role="alert">Project not found.</p>}
      {project && <>
        {project.description && <p className="description">{project.description}</p>}
        <Link className="back-link overview-entry" href={`/projects/${projectId}/overview`}>Project Overview →</Link>
        <div className="workspace-grid">
          <section className="surface collection">
            <div role="tablist" aria-label="Project contents" ref={tabList} className="tabs">
              {tabs.map((label, i) => (
                <button key={label} id={`workspace-tab-${i}`} role="tab" aria-selected={tab === label}
                  aria-controls={`workspace-panel-${i}`} tabIndex={tab === label ? 0 : -1}
                  onClick={() => setTab(label)} onKeyDown={navigate}>{label}</button>
              ))}
            </div>
            {tabs.map((label, i) => <div key={label} id={`workspace-panel-${i}`} role="tabpanel" aria-labelledby={`workspace-tab-${i}`} hidden={tab !== label} tabIndex={0}>
              {tab === label && (label === "Records" ? <><Records projectId={projectId} added={recordRevision} /><button type="button" aria-expanded={manual} onClick={()=>setManual(!manual)}>New manual record</button>{manual && <ReviewEditor projectId={projectId} onSaved={()=>setRecordRevision(n=>n+1)} />}</> : <CaptureHistory projectId={projectId} revision={captureRevision} />)}
            </div>)}
          </section>
          <QuickCapture projectId={projectId} onAdded={() => { setTab("Capture History"); setCaptureRevision(n => n + 1); }} />
        </div>
        <nav className="actions review-toolbar" aria-label="Review and Topics">
          <Link href={`/projects/${projectId}/review`}>Review saved proposals</Link>
          <Link href={`/projects/${projectId}/topics`}>Manage approved Topics</Link>
        </nav>
        <p className="summary-help"><Link href={`/projects/${projectId}/summary`}>Read Project Summary</Link></p>
      </>}
    </main>
  );
}
