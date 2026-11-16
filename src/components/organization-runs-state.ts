"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { runClient } from "../api/run-client";
import { HttpRequestError } from "../api/project-workspace-client";
import type { WorkspaceClient } from "../api/workspace-client";
import type { Capture, Proposal, RecordItem, Run, StartRun, Target } from "../types/api";
import { allPages, errorMessage } from "./workspace-data";

export type OrganizationClient = {
  runs: Pick<typeof runClient, "start" | "list" | "get" | "targets" | "advance" | "proposals">;
  sources: Pick<WorkspaceClient, "listCaptures" | "listRecords">;
};
type Pending = { kind: "start"; input: StartRun; key: string } |
  { kind: "advance"; runId: string; version: number; key: string };
type View = { run: Run; targets: Target[]; proposals: Proposal[] };
function remember(previous: Run[], current: Run) {
  return previous.some(run => run.id === current.id) ? previous.map(run => run.id === current.id ? current : run) : [current, ...previous];
}

export function useOrganizationRuns(projectId: string, api: OrganizationClient, initialRunId?: string) {
  const [sources, setSources] = useState<{ captures: Capture[]; records: RecordItem[] }>({ captures: [], records: [] });
  const [history, setHistory] = useState<Run[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState("");
  const [readError, setReadError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [reading, setReading] = useState(false);
  const [writing, setWriting] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [recovery, setRecovery] = useState<{ until: number; runId?: string } | null>(null);
  const lifetime = useRef({ active: true });
  const readSequence = useRef(0);
  const writeBusy = useRef(false);
  const readBusy = useRef(false);

  const loadRun = useCallback(async (id: string, preserve = false) => {
    const alive = lifetime.current;
    const request = ++readSequence.current;
    readBusy.current = true;
    setReading(true);
    setReadError("");
    if (!preserve) setView(null);
    try {
      const [detail, targets, proposals] = await Promise.all([
        api.runs.get(projectId, id),
        allPages(cursor => api.runs.targets(projectId, id, { cursor })),
        allPages(cursor => api.runs.proposals(projectId, id, { cursor })),
      ]);
      if (!alive.active || readSequence.current !== request) return;
      setView({ run: detail.data, targets, proposals });
      setHistory(previous => remember(previous, detail.data));
    } catch (cause) {
      if (alive.active && readSequence.current === request) setReadError(errorMessage(cause, "Unable to read saved progress. Try again."));
    } finally {
      if (alive.active && readSequence.current === request) { setReading(false); readBusy.current = false; }
    }
  }, [api, projectId]);

  useEffect(() => {
    const alive = { active: true };
    lifetime.current = alive;
    async function load() {
      try {
        const [runs, captures, records] = await Promise.all([
          allPages(cursor => api.runs.list(projectId, { cursor })),
          allPages(cursor => api.sources.listCaptures({ path: { projectId }, query: { cursor } })),
          allPages(cursor => api.sources.listRecords({ path: { projectId }, query: { cursor } })),
        ]);
        if (!alive.active) return;
        setHistory(runs);
        setSources({ captures, records });
        if (initialRunId) await loadRun(initialRunId);
        else if (runs[0]) await loadRun(runs[0].id);
      } catch (cause) {
        if (alive.active) setInitialError(errorMessage(cause, "Unable to load this Project's organization history."));
      } finally { if (alive.active) setInitialLoading(false); }
    }
    void load();
    return () => { alive.active = false; };
  }, [api, projectId, loadRun, initialRunId]);

  useEffect(() => {
    if (!recovery) return;
    const alive = lifetime.current;
    let timer: ReturnType<typeof setTimeout>;
    async function reconcile() {
      if (!alive.active) return;
      const remaining = recovery!.until - Date.now();
      if (remaining > 0) { timer = setTimeout(() => void reconcile(), Math.min(remaining, 2147483647)); return; }
      if (recovery!.runId) await loadRun(recovery!.runId, true);
      else {
        try {
          const runs = await allPages(cursor => api.runs.list(projectId, { cursor }));
          if (alive.active) setHistory(runs);
        } catch (cause) {
          if (alive.active) setReadError(errorMessage(cause, "Unable to read saved progress. Try again."));
        }
      }
      if (alive.active) setRecovery(null);
    }
    timer = setTimeout(() => void reconcile(), Math.max(0, Math.min(recovery.until - Date.now(), 2147483647)));
    return () => clearTimeout(timer);
  }, [recovery, api, projectId, loadRun]);

  async function submit(operation: Pending) {
    if (writeBusy.current || readBusy.current || recovery) return;
    const alive = lifetime.current;
    writeBusy.current = true;
    setWriting(true);
    setWriteError("");
    setPending(operation);
    try {
      const result = operation.kind === "start" ? await api.runs.start(projectId, operation.input, operation.key) :
        await api.runs.advance(projectId, operation.runId, operation.version, operation.key);
      if (!alive.active) return;
      setPending(null);
      setHistory(previous => remember(previous, result.data));
      setView(previous => previous?.run.id === result.data.id ? { ...previous, run: result.data } :
        { run: result.data, targets: [], proposals: [] });
      await loadRun(result.data.id, true);
    } catch (cause) {
      if (!alive.active) return;
      const known = cause instanceof HttpRequestError;
      const code = known ? cause.error.code : null;
      setWriteError(errorMessage(cause, "The result is unconfirmed. Retry the unacknowledged action with its original submission key."));
      if (known && (code === "operationInProgress" || code === "rateLimited")) {
        if (code === "rateLimited") setPending(null);
        setRecovery({ until: Date.now() + (cause.retryAfterMs ?? (code === "rateLimited" ? 60000 : 2000)),
          runId: operation.kind === "advance" ? operation.runId : undefined });
      } else if (known && (cause.status < 500 || code === "aiUnavailable" || code === "invalidAiOutput")) {
        setPending(null);
        if (operation.kind === "advance") await loadRun(operation.runId, true);
      }
      // Network/unknown server outcomes retain the exact request and key.
    } finally {
      if (alive.active) { setWriting(false); writeBusy.current = false; }
    }
  }

  function start(input: StartRun) {
    if (pending || initialLoading || initialError) return;
    void submit({ kind: "start", input, key: crypto.randomUUID() });
  }
  function advance() {
    if (!view || pending || readError || view.run.generation === "finished") return;
    void submit({ kind: "advance", runId: view.run.id, version: view.run.version, key: crypto.randomUUID() });
  }
  return { sources, history, view, initialLoading, initialError, readError, writeError, reading, writing,
    pending, recovery, start, advance, loadRun, retry: () => { if (pending) void submit(pending); } };
}
