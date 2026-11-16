"use client";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { topicClient } from "../api/topic-client";
import type { Catalog, ConfirmMerge, CreateTopic, LegacyLabel, MapLegacy, MergePreview, RenameTopic } from "../types/api";
import { errorMessage, useWorkspaceData } from "./workspace-data";
import { useReceiptMutation } from "./receipt-mutation";

type Operation = { kind: "create"; body: CreateTopic } | { kind: "rename"; id: string; body: RenameTopic } |
  { kind: "merge"; id: string; body: ConfirmMerge } | { kind: "map"; body: MapLegacy };
type Data = { catalog: Catalog; labels: LegacyLabel[]; cursor: string | null };
function TopicContents({ projectId, client, data, ready, refresh }: { projectId: string; client: typeof topicClient; data: Data; ready: boolean; refresh: () => void }) {
  const catalog = data.catalog;
  const [name, setName] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [source, setSource] = useState(""); const [destination, setDestination] = useState("");
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [readError, setReadError] = useState("");
  const [validation, setValidation] = useState("");
  const [more, setMore] = useState<{ origin: Data; labels: LegacyLabel[]; cursor: string | null } | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const previewSequence = useRef(0); const paging = useRef(false);
  const mutation = useReceiptMutation(async (operation: Operation, key: string) => {
    switch (operation.kind) {
      case "create": return client.create(projectId, operation.body, key);
      case "rename": return client.rename(projectId, operation.id, operation.body, key);
      case "merge": return client.merge(projectId, operation.id, operation.body, key);
      case "map": return client.mapLegacy(projectId, operation.body, key);
    }
  }, refresh);
  const locked = mutation.locked || !ready || previewBusy || mutation.conflict;
  const labels = more?.origin === data ? more.labels : data.labels;
  const cursor = more?.origin === data ? more.cursor : data.cursor;
  const freshPreview = preview && preview.sourceId === source && preview.destinationId === destination && preview.expectedCatalogVersion === catalog.version && !mutation.conflict;
  function topicName(value: string) {
    const trimmed = value.trim();
    if (!trimmed || [...trimmed].length > 120 || !trimmed.isWellFormed() || trimmed.includes("\0")) {
      setValidation("Enter a Topic name with 1–120 Unicode characters."); return null;
    }
    setValidation(""); return trimmed;
  }
  function changePair(which: "source" | "destination", value: string) {
    previewSequence.current++; setPreview(null); setConfirmed(false); setPreviewBusy(false);
    if (which === "source") setSource(value); else setDestination(value);
  }
  async function previewMerge() {
    if (locked || !source || !destination || source === destination) return;
    const sequence = ++previewSequence.current; setPreviewBusy(true); setReadError(""); setConfirmed(false); setPreview(null);
    try { const response = await client.previewMerge(projectId, source, destination); if (sequence === previewSequence.current) setPreview(response.data); }
    catch (cause) { if (sequence === previewSequence.current) setReadError(errorMessage(cause, "Unable to preview this merge. Try again.")); }
    finally { if (sequence === previewSequence.current) setPreviewBusy(false); }
  }
  async function loadMore() {
    if (!cursor || paging.current) return;
    paging.current = true; setMoreBusy(true); setReadError("");
    try {
      const page = await client.legacyLabels(projectId, { cursor });
      const merged = new Map([...labels, ...page.data].map(label => [label.label, label]));
      setMore({ origin: data, labels: [...merged.values()], cursor: page.nextCursor });
    } catch (cause) { setReadError(errorMessage(cause, "Unable to load more labels. Try again.")); }
    finally { paging.current = false; setMoreBusy(false); }
  }
  return <div className="form-stack topic-management">
    <p>{catalog.topics.length} of {catalog.maxActive} Topic slots</p>
    {mutation.result && <p role="status">Topic change saved.</p>}
    {mutation.error && <p role="alert">{mutation.error}</p>}
    {validation && <p role="alert">{validation}</p>}
    {mutation.conflict && <label className="review-check"><input type="checkbox" checked={false} disabled={!ready} onChange={() => {
      setPreview(null); setConfirmed(false); mutation.confirmChanges();
    }} />I reviewed the updated Topics</label>}
    {mutation.pending && !mutation.busy && <button disabled={mutation.waiting} onClick={mutation.retry}>Retry unacknowledged Topic change</button>}
    {mutation.waiting && <p role="status">Wait for the server retry window before trying again.</p>}
    {mutation.busy && <p role="status">Saving Topic change…</p>}
    <section className="surface inset"><h2>Approved Topics</h2><p className="muted">Renaming changes the label; merging preserves Records and moves their Topic assignment.</p>
      <fieldset disabled={locked} className="form-stack"><legend>Create or rename</legend>
        <label>New Topic name<input value={name} onChange={event => { setValidation(""); setName(event.target.value); }} /></label>
        <button disabled={!name.trim() || catalog.topics.length >= catalog.maxActive} onClick={() => {
          const approved = topicName(name); if (approved !== null) mutation.submit({ kind: "create", body: { name: approved, expectedCatalogVersion: catalog.version } });
        }}>Approve new Topic</button>
        {catalog.topics.map(topic => <div key={topic.id} className="form-stack">
          <label>Rename {topic.name}<input value={names[topic.id] ?? topic.name} onChange={event => { setValidation(""); setNames({ ...names, [topic.id]: event.target.value }); }} /></label>
          <button disabled={!(names[topic.id] ?? topic.name).trim()} onClick={() => {
            const approved = topicName(names[topic.id] ?? topic.name); if (approved !== null) mutation.submit({ kind: "rename", id: topic.id,
              body: { name: approved, expectedCatalogVersion: catalog.version, expectedVersion: topic.version } });
          }}>Save name for {topic.name}</button>
        </div>)}
      </fieldset>
    </section>
    <section className="surface inset"><h2>Merge Topics</h2><fieldset disabled={mutation.locked || !ready || mutation.conflict} className="form-stack"><legend>Choose the Topics to combine</legend>
      <label>Merge source<select value={source} onChange={event => changePair("source", event.target.value)}><option value="">Choose source</option>{catalog.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      <label>Merge destination<select value={destination} onChange={event => changePair("destination", event.target.value)}><option value="">Choose destination</option>{catalog.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      <button disabled={previewBusy || !source || !destination || source === destination} onClick={() => void previewMerge()}>Preview merge</button>
      {previewBusy && <p role="status">Reading merge preview…</p>}
      {freshPreview && <><p>{preview.affectedRecords} records will be reassigned. The source Topic will be retired.</p>
        <label className="review-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />I confirm this Topic merge</label></>}
      <button disabled={!freshPreview || !confirmed} onClick={() => { if (freshPreview && confirmed) mutation.submit({ kind: "merge", id: source,
        body: { destinationId: destination, expectedCatalogVersion: preview.expectedCatalogVersion, previewToken: preview.previewToken, confirm: true } }); }}>Confirm merge</button>
    </fieldset></section>
    <section className="surface inset"><h2>Unmapped legacy labels</h2><p className="muted">Legacy labels remain separate until you explicitly assign an approved Topic.</p>
      {!labels.length && <p>No unmapped legacy labels.</p>}
      <fieldset disabled={locked} className="form-stack"><legend>Map existing Records</legend>{labels.map(label => <div key={label.label} className="form-stack"><p>{label.label}</p><p>{label.recordCount} Records</p>
        <label>Map {label.label} to<select value={mapping[label.label] ?? ""} onChange={event => setMapping({ ...mapping, [label.label]: event.target.value })}><option value="">Choose approved Topic</option>{catalog.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
        <button disabled={!mapping[label.label]} onClick={() => mutation.submit({ kind: "map", body: { legacyLabel: label.label, topicId: mapping[label.label], expectedCatalogVersion: catalog.version } })}>Map {label.label}</button>
      </div>)}</fieldset>
      {cursor && <button disabled={moreBusy || !ready} onClick={() => void loadMore()}>Load more legacy labels</button>}
    </section>{readError && <p role="alert">{readError}</p>}
  </div>;
}
function TopicsWorkspace({ projectId, client }: { projectId: string; client: typeof topicClient }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => { const [catalog, labels] = await Promise.all([client.list(projectId), client.legacyLabels(projectId)]);
    return { catalog: catalog.data, labels: labels.data, cursor: labels.nextCursor }; }, [projectId, client]);
  const result = useWorkspaceData(load, revision);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  return <main className="workspace-width page"><Link className="back-link" href={`/projects/${projectId}`}>← Back to Workspace</Link>
    <h1>Manage approved Topics</h1><Link href={`/projects/${projectId}/review`}>Review project knowledge</Link>
    <button onClick={refresh}>Reload Topics</button>
    {result.state === "loading" && <p role="status">Reading Topics…</p>}{result.state === "error" && <p role="alert">{result.message}</p>}
    {result.data && <TopicContents projectId={projectId} client={client} data={result.data} ready={result.state === "ready"} refresh={refresh} />}
  </main>;
}
export function TopicManagement({ projectId, userId, client = topicClient }: { projectId: string; userId: string; client?: typeof topicClient }) {
  return <TopicsWorkspace key={`${userId}:${projectId}`} projectId={projectId} client={client} />;
}
