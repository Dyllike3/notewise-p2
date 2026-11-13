"use client";

import { useRef, useState } from "react";
import type { Capture, CaptureProposal, CreateRecordRequest, RecordType } from "../types/api";
import { acceptProposal, manualRecord, rejectProposal } from "../api/review-client";
import { typeLabels } from "../workspace-fields";
import { errorMessage } from "./workspace-data";

type Props = {projectId:string; source?:Capture; proposal?:CaptureProposal; onSaved:()=>void};

export function ReviewEditor({projectId,source,proposal,onSaved}:Props) {
  const after = proposal?.after;
  const locked = source?.hintMode === "locked";
  const [type,setType] = useState<RecordType>(after?.type ?? source?.typeHint ?? "unsorted");
  const [topic,setTopic] = useState(after?.topic.kind === "candidate" ? after.topic.name : "");
  const [title,setTitle] = useState(after?.title ?? "");
  const [body,setBody] = useState(after?.body ?? source?.rawText ?? "");
  const [confirmed,setConfirmed] = useState(false);
  const [unlock,setUnlock] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [outcome,setOutcome] = useState("");
  const active = useRef(false);
  const receipts = useRef(new Map<string,string>());
  function keyFor(input:unknown) {
    const fingerprint = JSON.stringify(input);
    const key = receipts.current.get(fingerprint) ?? crypto.randomUUID();
    receipts.current.set(fingerprint,key);
    return key;
  }
  async function submit(reject:boolean) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setError("");
    try {
      if (reject && proposal && source) {
        const review = {expectedCatalogVersion:proposal.catalogVersion,items:[
          {action:"reject" as const,proposalId:proposal.id,expectedVersion:proposal.version}]};
        await rejectProposal(source,keyFor(review),review);
      } else {
        const fields:CreateRecordRequest["body"] = {type,topic:topic.trim() || null,title:title.trim(),body,
          ...(type === "decision" && confirmed && {confirmDecision:true}), ...(locked && unlock && {unlockType:true})};
        if (!fields.title || !body.trim()) { setError("Enter a title and body."); return; }
        if (type === "decision" && !confirmed) { setError("Confirm the Decision before saving."); return; }
        if (proposal && source) {
          const item = {...fields,suggestionId:proposal.id};
          await acceptProposal(source.id,keyFor(item),item);
        } else {
          await manualRecord(projectId,{...fields,captureId:source?.id ?? null});
        }
      }
      setOutcome(reject ? "Proposal rejected." : "Record saved.");
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause,proposal ? "Unable to confirm the review. Retry the same choice or reopen saved review." :
        "Unable to confirm the save. Check Records before submitting again."));
    } finally {
      setPending(false);
      active.current=false;
    }
  }
  if (outcome) return <p role="status">{outcome}</p>;
  return <form className="form-stack" onSubmit={event=>{event.preventDefault();void submit(false);}}>
    <fieldset disabled={pending} className="form-stack">
      <legend>{proposal ? "Review proposal" : "Create manual record"}</legend>
      {locked && <label><input type="checkbox" checked={unlock} onChange={e=>{
        setUnlock(e.target.checked); if (!e.target.checked && source.typeHint) setType(source.typeHint); setConfirmed(false);
      }}/> Unlock Type for this Record</label>}
      <label>Record Type<select value={type} disabled={locked && !unlock} onChange={e=>{setType(e.target.value as RecordType);setConfirmed(false);}}>
        {Object.entries(typeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Topic (optional legacy label)<input value={topic} maxLength={120} onChange={e=>setTopic(e.target.value)}/></label>
      <label>Record title<input required value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Record body<textarea required value={body} maxLength={5000} onChange={e=>setBody(e.target.value)}/></label>
      {type === "decision" && <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I am making this decision now</label>}
      <button type="submit">{pending ? "Saving…" : proposal ? "Accept proposal" : "Save manual record"}</button>
      {proposal && <button type="button" onClick={()=>void submit(true)}>Reject proposal</button>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>;
}
