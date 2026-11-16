"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { runClient } from "../api/run-client";
import { createProjectWorkspaceClient } from "../api/project-workspace-client";
import type { EntityRef, Scope } from "../types/api";
import { useOrganizationRuns, type OrganizationClient } from "./organization-runs-state";

export type { OrganizationClient } from "./organization-runs-state";

function OrganizationView({ projectId, api, reload, initialRunId }: {
  projectId: string; api: OrganizationClient; reload: () => void; initialRunId?: string;
}) {
  const state = useOrganizationRuns(projectId, api, initialRunId);
  const [mode, setMode] = useState<Scope["mode"]>("new");
  const [selected, setSelected] = useState<EntityRef[]>([]);
  const [includeContext, setIncludeContext] = useState(true);
  const [confirmAll, setConfirmAll] = useState(false);
  const { captures, records } = state.sources;
  const locked = state.writing || state.reading || !!state.pending || !!state.recovery;
  const actionLocked = state.writing || state.reading || !!state.recovery;
  const run = state.view?.run;
  const currentRunId = run?.id;

  useEffect(() => {
    if (!currentRunId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("run") === currentRunId) return;
    url.searchParams.set("run", currentRunId);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [currentRunId]);

  function select(ref: EntityRef, checked: boolean) {
    setSelected(previous => checked ? previous.some(item => item.kind === ref.kind && item.id === ref.id) ? previous : [...previous, ref] :
      previous.filter(item => item.kind !== ref.kind || item.id !== ref.id));
  }
  function start(event: FormEvent) {
    event.preventDefault();
    if (locked || (mode === "all" && !confirmAll) || (mode === "selected" && (!selected.length || selected.length > 100))) return;
    state.start({ scope: mode === "selected" ? { mode, targets: selected } : { mode }, includeRecordContext: includeContext });
    if (mode === "all") setConfirmAll(false);
  }
  function targetName(ref: EntityRef) {
    return ref.kind === "capture" ? captures.find(capture => capture.id === ref.id)?.rawText ?? `Capture ${ref.id}` :
      records.find(record => record.id === ref.id)?.title ?? `Record ${ref.id}`;
  }

  return <main className="workspace-width page">
    <Link className="back-link" href={`/projects/${projectId}`}>← Back to Workspace</Link>
    <h1>Organize your Project</h1>
    <p className="description">Choose what may change. Your original captures stay safe, and every proposal needs review before it becomes accepted knowledge.</p>
    {state.initialLoading && <p role="status">Loading organization history…</p>}
    {state.initialError && <div className="surface inset"><p role="alert">{state.initialError}</p>
      <button onClick={reload}>Retry loading Project</button></div>}
    {!state.initialLoading && !state.initialError && <>
      <div className="runs-layout">
        <section className="surface inset" aria-labelledby="new-run-heading">
          <h2 className="section-title" id="new-run-heading">New organization</h2>
          <form onSubmit={start} className="form-stack">
            <fieldset disabled={locked} className="form-stack">
              <legend>Modification scope</legend>
              <div className="actions">{(["new", "selected", "all"] as const).map(value =>
                <label className="radio-row" key={value}><input type="radio" name="scope" value={value} checked={mode === value}
                  onChange={() => { setMode(value); setConfirmAll(false); }} />{value === "new" ? "New" : value === "selected" ? "Selected" : "All"}</label>)}</div>
              {mode === "new" && <p className="muted">Only captures without a successful first organization. Successful empty results are already processed.</p>}
              {mode === "selected" && <>
                <p className="muted">Select 1–100 captures or accepted records. Unselected records may support the analysis but cannot receive changes.</p>
                <p aria-live="polite">{selected.length} selected</p>
                <fieldset className="run-selection"><legend>Captures</legend>
                  {!captures.length && <p>No captures available.</p>}
                  {captures.map(capture => <label key={capture.id} className="run-choice"><input type="checkbox"
                    checked={selected.some(ref => ref.kind === "capture" && ref.id === capture.id)}
                    onChange={event => select({ kind: "capture", id: capture.id }, event.target.checked)} />
                    <span>{capture.rawText}</span></label>)}
                </fieldset>
                <fieldset className="run-selection"><legend>Accepted records</legend>
                  {!records.length && <p>No accepted records available.</p>}
                  {records.map(record => <label key={record.id} className="run-choice"><input type="checkbox"
                    checked={selected.some(ref => ref.kind === "record" && ref.id === record.id)}
                    onChange={event => select({ kind: "record", id: record.id }, event.target.checked)} />
                    <span>{record.title}</span></label>)}
                </fieldset>
              </>}
              {mode === "all" && <div className="run-confirm">
                <p>This will snapshot {captures.length} captures and {records.length} accepted records, including older records.</p>
                <label className="run-choice"><input type="checkbox" checked={confirmAll} onChange={event => setConfirmAll(event.target.checked)} />
                  <span>I confirm reorganizing all current captures and records.</span></label>
              </div>}
              <label className="run-choice"><input type="checkbox" checked={includeContext} onChange={event => setIncludeContext(event.target.checked)} />
                <span>Use relevant Records as context</span></label>
              <p className="muted">Context is read-only. Starting saves the scope without calling AI. Processing a target is a separate action and may incur provider costs.</p>
            </fieldset>
            <button className="primary" disabled={locked || (mode === "all" && !confirmAll) ||
              (mode === "selected" && (!selected.length || selected.length > 100))}>
              {mode === "all" ? "Reorganize All" : mode === "selected" ? "Organize Selected" : "Organize New"}</button>
          </form>
        </section>
        <section className="surface inset" aria-labelledby="run-history-heading">
          <h2 className="section-title" id="run-history-heading">Run history</h2>
          {!state.history.length && <p>No saved runs yet.</p>}
          <ul className="card-list">{state.history.map(item => <li className="entry" key={item.id}>
            <button disabled={actionLocked || !!state.pending} aria-pressed={run?.id === item.id}
              onClick={() => void state.loadRun(item.id)}>Open {item.mode} run · {new Date(item.createdAt).toLocaleString()}</button>
            <p className="muted">{item.generation} · {item.completedTargets}/{item.totalTargets} targets · {item.pendingProposals} pending proposals</p>
          </li>)}</ul>
          <p className="muted">Opening saved history uses reads only. It never resumes AI processing.</p>
        </section>
      </div>
      {state.writing && <p role="status">{state.pending?.kind === "start" ? "Saving organization scope…" : "Processing one target…"}</p>}
      {state.writeError && <p className="run-feedback" role="alert">{state.writeError}</p>}
      {state.recovery && <p role="status">Waiting for the server retry window. Progress will be read again; AI will not resume automatically.</p>}
      {state.pending && !state.writing && <button className="primary" disabled={actionLocked} onClick={state.retry}>
        {state.pending.kind === "start" ? "Retry unacknowledged start" : "Retry unacknowledged step"}</button>}
      {state.reading && <p role="status">Reading saved progress…</p>}
      {state.readError && <div><p role="alert">{state.readError}</p>
        <button disabled={actionLocked} onClick={() => run ? void state.loadRun(run.id, true) : reload()}>Retry reading progress</button></div>}
      {state.view && <section className="surface inset run-detail" aria-labelledby="run-progress-heading">
        <h2 className="section-title" id="run-progress-heading">Organization progress</h2>
        <progress aria-label="Completed targets" value={run!.completedTargets} max={Math.max(1, run!.totalTargets)} />
        <p role="status">{run!.completedTargets} of {run!.totalTargets} targets completed. {run!.pendingProposals} proposals pending review.</p>
        <p>Generation {run!.generation}.</p>
        {run!.lastError && <p role="alert">{run!.lastError === "aiUnavailable" ? "AI is unavailable. Your saved progress is safe." :
          run!.lastError === "rateLimited" ? "The provider limit was reached. Your saved progress is safe." : "The provider returned unsupported output. Your saved progress is safe."}</p>}
        <div className="actions">
          {run!.generation !== "finished" && <button className="primary" disabled={locked || !!state.readError} onClick={state.advance}>
            {run!.generation === "failed" ? "Resume" : "Process next target"}</button>}
          <button disabled={actionLocked} onClick={() => void state.loadRun(run!.id, true)}>Refresh progress</button>
        </div>
        <div className="runs-layout">
          <section aria-labelledby="frozen-targets-heading"><h3 id="frozen-targets-heading">Frozen targets</h3>
            <p className="muted">Only these targets can receive proposals. Later arrivals belong to another run.</p>
            {!state.view.targets.length && <p>No targets in this run.</p>}
            <ol className="card-list">{state.view.targets.map(target => <li className="entry" key={`${target.ref.kind}:${target.ref.id}`}>
              <p className="raw-text">{targetName(target.ref)}</p><p className="muted">{target.ref.kind} · {target.outcome}
                {target.baseVersion !== null && ` · base version ${target.baseVersion}`}</p>
            </li>)}</ol>
          </section>
          <section aria-labelledby="supporting-context-heading"><h3 id="supporting-context-heading">Supporting context policy</h3>
            <p>{run!.includeRecordContext ? "Up to eight recent accepted records from this Project may support each target. Context-only records cannot receive edits." :
              "Additional accepted records are not included as supporting context."}</p>
          </section>
        </div>
        <section aria-labelledby="saved-proposals-heading"><h3 id="saved-proposals-heading">Saved proposals</h3>
          {state.view.proposals.length > 0 && <Link href={`/projects/${projectId}/review?run=${run!.id}`}>Review this run</Link>}
          <p className="muted">Proposals stay separate from accepted records until you review them.</p>
          {!state.view.proposals.length && <p>{run!.generation === "finished" ? "No proposals for these targets." : "No saved proposals yet."}</p>}
          {state.view.proposals.map(item => <details className="entry run-proposal" key={item.id}>
            <summary>{item.after.title}</summary><p>Status: {item.status}</p><p>{item.reason}</p>
            <p className="raw-text">{item.after.body}</p>
            {item.evidence.map((evidence, i) => <blockquote className="raw-text" key={i}>{evidence.excerpt}</blockquote>)}
          </details>)}
        </section>
      </section>}
    </>}
  </main>;
}

export function OrganizationRuns({ projectId, userId, client, initialRunId }: {
  projectId: string; userId: string; client?: OrganizationClient; initialRunId?: string;
}) {
  const api = useMemo(() => client ?? { runs: runClient, sources: createProjectWorkspaceClient(userId) }, [client, userId]);
  const [revision, setRevision] = useState(0);
  return <OrganizationView key={`${userId}:${projectId}:${initialRunId ?? ""}:${revision}`} projectId={projectId} api={api}
    initialRunId={initialRunId} reload={() => setRevision(n => n + 1)} />;
}
