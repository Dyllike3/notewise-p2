"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useWorkspaceClient } from "./workspace-context";
import type { CreateCaptureRequest, HintMode, RecordType } from "../types/api";
import { errorMessage } from "./workspace-data";
import { hintLabels, typeLabels } from "../workspace-fields";

export default function QuickCapture({ projectId, onAdded }: { projectId: string; onAdded: () => void }) {
  const workspaceClient = useWorkspaceClient();
  const [rawText, setRawText] = useState("");
  const [mode, setMode] = useState<HintMode>("auto");
  const [type, setType] = useState<RecordType | "">("");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<"text" | "type" | null>(null);
  const errorId = useId();
  const textInput = useRef<HTMLTextAreaElement>(null);
  const typeInput = useRef<HTMLSelectElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [pending, setPending] = useState<CreateCaptureRequest | null>(null);
  const sameSubmission = pending !== null && pending.body.rawText === rawText &&
    pending.body.hintMode === mode && pending.body.typeHint === (mode === "auto" ? null : type);

  function edited() {
    setError("");
    setErrorField(null);
    setMessage("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setMessage("");
    if (!rawText.trim() || [...rawText].length > 5000) {
      setError("Enter capture text between 1 and 5,000 characters.");
      setErrorField("text"); textInput.current?.focus();
      return;
    }
    let body: CreateCaptureRequest["body"];
    if (mode === "auto") body = { rawText, hintMode: mode, typeHint: null };
    else if (type) body = { rawText, hintMode: mode, typeHint: type };
    else {
      setError("Choose a record type for this hint.");
      setErrorField("type"); typeInput.current?.focus();
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    setErrorField(null);
    try {
      const request = sameSubmission ? pending : { path: { projectId }, headers: { "Idempotency-Key": crypto.randomUUID() }, body };
      setPending(request);
      await workspaceClient.createCapture(request);
      setPending(null);
      setRawText("");
      setMessage("Added to capture history.");
      onAdded();
    } catch (cause) {
      setError(errorMessage(cause, "Unable to confirm your capture. Retry to check this submission."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="surface inset capture-panel" aria-labelledby="quick-capture">
      <h2 className="section-title" id="quick-capture">Quick Capture</h2>
      <form className="form-stack" onSubmit={submit} aria-busy={busy}>
        <label>Capture text<textarea ref={textInput} rows={5} disabled={busy} aria-invalid={errorField === "text" || undefined} aria-describedby={errorField === "text" ? errorId : undefined} value={rawText} onChange={e => { edited(); setRawText(e.target.value); }} placeholder="Write a note, idea or reference…" /></label>
        <fieldset disabled={busy}>
          <legend>Type hint</legend>
          {(Object.keys(hintLabels) as HintMode[]).map(value => (
            <label className="radio-row" key={value}><input type="radio" name="hint" checked={mode === value} onChange={() => { edited(); setMode(value); }} />{hintLabels[value]}</label>
          ))}
        </fieldset>
        {mode !== "auto" && <label>Record type<select ref={typeInput} disabled={busy} aria-invalid={errorField === "type" || undefined} aria-describedby={errorField === "type" ? errorId : undefined} value={type} onChange={e => { edited(); setType(e.target.value as RecordType | ""); }}>
          <option value="">Choose a type</option>
          {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        {error && <p id={errorId} role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Adding…" : sameSubmission ? "Retry capture" : "Add capture"}</button>
        {message && <p role="status" aria-atomic="true">{message}</p>}
      </form>
    </section>
  );
}
