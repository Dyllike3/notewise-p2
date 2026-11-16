"use client";
import { useState } from "react";
import type { Catalog, OverviewRecord, Proposal, RecordType, Review } from "../types/api";
import { typeLabels } from "../workspace-fields";
import type { ProjectReviewClient } from "./project-review";
import { useReceiptMutation } from "./receipt-mutation";

export function ProposalReview({ projectId, runId, proposal, catalog, current, client, refresh, ready }: {
  projectId: string; runId: string; proposal: Proposal; catalog: Catalog; current?: OverviewRecord;
  client: ProjectReviewClient; refresh: () => void; ready: boolean;
}) {
  const [type, setType] = useState<RecordType>(proposal.after.type);
  const [title, setTitle] = useState(proposal.after.title);
  const [body, setBody] = useState(proposal.after.body);
  const [topicId, setTopic] = useState(proposal.after.topic.kind === "existing" ? proposal.after.topic.topicId : "");
  const [unlock, setUnlock] = useState(false);
  const [decision, setDecision] = useState(false);
  const context = `${catalog.version}:${proposal.version}:${proposal.status}:${current?.version ?? ""}`;
  const [reviewed, setReviewed] = useState(context);
  const [validation, setValidation] = useState("");
  const mutation = useReceiptMutation((input: Review, key: string) => client.runs.review(projectId, runId, input, key), refresh);
  const needsReview = mutation.conflict || reviewed !== context;
  const terminal = proposal.status === "accepted" || proposal.status === "rejected" || mutation.result !== null;
  const locked = mutation.locked || !ready || terminal;

  function act(reject: boolean) {
    setValidation("");
    if (locked) return;
    if (!reject && (proposal.status === "stale" || needsReview)) { setValidation("Review the updated evidence and Topics first."); return; }
    if (!reject && (!title.trim() || !body.trim() || [...title.trim()].length > 160 || [...body].length > 5000)) {
      setValidation("Enter a title (1–160 characters) and body (1–5000 characters)."); return;
    }
    if (!reject && type === "decision" && !decision) { setValidation("Confirm the Decision before saving."); return; }
    const item: Review["items"][number] = reject ? { proposalId: proposal.id, expectedVersion: proposal.version, action: "reject" } : {
      proposalId: proposal.id, expectedVersion: proposal.version, action: "accept",
      fields: { type, title: title.trim(), body, topicId: topicId || null },
      ...(type === "decision" && { confirmDecision: true as const }),
      ...(proposal.typeLocked && unlock && { unlockType: true as const }),
    };
    mutation.submit({ expectedCatalogVersion: catalog.version, items: [item] });
  }
  return <article className="surface inset review-card" aria-labelledby={`proposal-${proposal.id}`}>
    <h3 className="section-title" id={`proposal-${proposal.id}`}>{proposal.after.title}</h3>
    <p>{proposal.reason}</p>
    {proposal.kind === "update" && <section aria-label="Before" className="review-before">
      <h4>Before · version {proposal.baseVersion}</h4><p>{proposal.before.title}</p>
      <p className="raw-text">{proposal.before.body}</p><p>{typeLabels[proposal.before.type]} · {proposal.before.topic ?? "Unassigned"}</p>
      {current && current.version !== proposal.baseVersion && <div><h4>Current saved Record · version {current.version}</h4>
        <p className="raw-text">{current.body}</p><p>This Record changed after the proposal was generated.</p></div>}
    </section>}
    <details className="review-evidence" open><summary>Source evidence</summary>{proposal.evidence.map((evidence, index) =>
      <div key={index}><p className="muted">{evidence.source.kind === "capture" ? "Original capture" : `Accepted record · evidence version ${evidence.recordVersion}`}</p>
        <blockquote className="raw-text">{evidence.excerpt}</blockquote></div>)}</details>
    {mutation.result && <p role="status">{mutation.result.input.items[0].action === "reject" ? "Proposal rejected." : "Record saved."}</p>}
    {!mutation.result && terminal && <p role="status">Proposal {proposal.status}.</p>}
    {!terminal && <form className="form-stack" onSubmit={event => { event.preventDefault(); act(false); }}>
      {proposal.status === "stale" && <p role="alert">This proposal is stale. Keep the current Record; reject this proposal or request a fresh evaluation.</p>}
      {needsReview && <label className="review-check"><input type="checkbox" checked={false} disabled={mutation.locked || !ready}
        onChange={() => { setReviewed(context); mutation.confirmChanges(); setDecision(false); }} />I reviewed the updated evidence and Topics</label>}
      <fieldset disabled={locked} className="form-stack"><legend>After · your reviewed values</legend>
        {proposal.typeLocked && <label className="review-check"><input type="checkbox" checked={unlock} onChange={event => {
          setUnlock(event.target.checked); if (!event.target.checked) setType(proposal.after.type); setDecision(false);
        }} />Unlock Type for this Record</label>}
        <label>Reviewed Type<select value={type} disabled={proposal.typeLocked && !unlock}
          onChange={event => { setType(event.target.value as RecordType); setDecision(false); }}>
          {Object.entries(typeLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Approved Topic<select value={topicId} onChange={event => setTopic(event.target.value)}>
          <option value="">Unassigned</option>{catalog.topics.map(topic => <option value={topic.id} key={topic.id}>{topic.name}</option>)}</select></label>
        {proposal.after.topic.kind === "candidate" && <p className="muted">Suggested label: {proposal.after.topic.name}. Approve it in Topic management before assigning it.</p>}
        <label>Reviewed title<input value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Reviewed body<textarea rows={4} value={body} onChange={event => setBody(event.target.value)} /></label>
        {type === "decision" && <label className="review-check"><input type="checkbox" checked={decision && !needsReview}
          disabled={needsReview} onChange={event => setDecision(event.target.checked)} />I am making this decision now</label>}
        <div className="actions"><button className="primary" disabled={needsReview || proposal.status === "stale"}>Accept reviewed proposal</button>
          <button type="button" onClick={() => act(true)}>Reject proposal</button></div>
      </fieldset>
    </form>}
    {validation && <p role="alert">{validation}</p>}{mutation.error && <p role="alert">{mutation.error}</p>}
    {mutation.busy && <p role="status">Saving your review…</p>}
    {mutation.waiting && <p role="status">Waiting for the server retry window. Only saved data will be reloaded.</p>}
    {mutation.pending && !mutation.busy && <button disabled={mutation.waiting} onClick={mutation.retry}>Retry unacknowledged review</button>}
  </article>;
}
