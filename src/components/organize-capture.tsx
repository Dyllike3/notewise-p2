"use client";

import { useRef, useState } from "react";
import type { ApiError, Capture } from "../types/api";
import { savedReview } from "../api/review-client";
import { errorMessage } from "./workspace-data";
import { useWorkspaceClient } from "./workspace-context";
import { ReviewEditor } from "./review-editor";

export function OrganizeCapture({ source }: { source: Capture }) {
  const client = useWorkspaceClient();
  const active = useRef(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const [manual,setManual] = useState(false);
  const [items,setItems] = useState<Awaited<ReturnType<typeof savedReview>> | null>(null);
  async function open(generate:boolean) {
    if (active.current) return;
    active.current=true;
    setPending(true);
    setError("");
    setMessage("");
    try {
      if (generate) await client.organizeCapture({path:{captureId:source.id}});
      setItems(await savedReview(source));
    } catch (cause) {
      if (!generate && (cause as ApiError)?.error?.code === "notFound") setMessage("No saved organization found. Your original capture is available.");
      else setError(errorMessage(cause,"Unable to load proposals. Your original capture is saved."));
    } finally {setPending(false); active.current=false;}
  }
  return <div className="form-stack mt-3">
    <button type="button" disabled={pending} onClick={()=>void open(false)}>Open saved review</button>
    {items === null && <button type="button" disabled={pending} onClick={()=>void open(true)}>{error ? "Retry organization" : "Organize capture"}</button>}
    {pending && <p role="status">Loading proposals…</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {items && <p role="status">{items.length ? "Proposals for review" : "No suggestions. Your original capture is saved."}</p>}
    {items?.map(({proposal:item,label})=><section className="entry" key={item.id + ":" + item.version}>
      <h4>{item.after.title}</h4>
      <blockquote className="raw-text">{item.evidence[0].excerpt}</blockquote><p>{item.reason}</p>
      {item.status === "pending" ? <ReviewEditor projectId={source.projectId} source={source} proposal={item} initialTopic={label}/> :
        <p>Proposal {item.status}.</p>}
    </section>)}
    {items && <button type="button" onClick={()=>{setItems(null);setMessage("Original capture kept. Pending proposals remain available.");}}>Keep raw capture and close review</button>}
    <button type="button" aria-expanded={manual} onClick={()=>setManual(!manual)}>Create record from capture</button>
    {manual && <ReviewEditor projectId={source.projectId} source={source}/>}
  </div>;
}
