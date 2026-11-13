"use client";

import { useRef, useState } from "react";
import type { SuggestedRecord } from "../types/api";
import { typeLabels } from "../workspace-fields";
import { errorMessage } from "./workspace-data";
import { useWorkspaceClient } from "./workspace-context";

export function OrganizeCapture({ captureId }: { captureId: string }) {
  const client = useWorkspaceClient();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<SuggestedRecord[] | null>(null);
  async function organize() {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError("");
    try {
      const response = await client.organizeCapture({ path: { captureId } });
      setItems(response.data.suggestions);
    } catch (cause) {
      setError(errorMessage(cause, "Unable to organize. Your original capture is saved."));
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return <div className="form-stack mt-3">
    {items === null && <button type="button" disabled={pending} onClick={organize}>
      {pending ? "Organizing…" : error ? "Retry organization" : "Organize capture"}
    </button>}
    {pending && <p role="status">Generating proposals…</p>}
    {error && <p role="alert">{error}</p>}
    {items && <p role="status">{items.length ? "Proposals for review" : "No suggestions. Your original capture is saved."}</p>}
    {!!items?.length && <ul>{items.map(item => <li key={item.id} className="entry">
      <p>{typeLabels[item.type]} · {item.topic ?? "Unknown Topic"}</p>
      <h4>{item.title}</h4><p className="raw-text">{item.body}</p>
      <blockquote className="raw-text">{item.sourceExcerpt}</blockquote><p>{item.reason}</p>
      {item.type === "decision" && <p>Proposed decision. Explicit confirmation is required before saving a Record.</p>}
    </li>)}</ul>}
  </div>;
}
