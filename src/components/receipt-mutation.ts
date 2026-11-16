"use client";
import { useEffect, useRef, useState } from "react";
import type { ApiError } from "../types/api";
import { errorMessage } from "./workspace-data";

export function useReceiptMutation<Input, Result>(send: (input: Input, key: string) => Promise<Result>, refresh: () => void | Promise<unknown>) {
  const [pending, setPending] = useState<{ input: Input; key: string } | null>(null);
  const [result, setResult] = useState<{ value: Result; input: Input } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const active = useRef(false);
  const lifetime = useRef({ active: true });
  useEffect(() => { const alive = { active: true }; lifetime.current = alive; return () => { alive.active = false; }; }, []);
  useEffect(() => {
    if (!waitUntil) return;
    const alive = lifetime.current;
    let timer: ReturnType<typeof setTimeout>;
    async function reconcile() {
      if (!alive.active) return;
      if (Date.now() < waitUntil) { timer = setTimeout(() => void reconcile(), Math.min(waitUntil - Date.now(), 2147483647)); return; }
      try { await refresh(); } finally { if (alive.active) setWaitUntil(0); }
    }
    timer = setTimeout(() => void reconcile(), Math.min(Math.max(0, waitUntil - Date.now()), 2147483647));
    return () => clearTimeout(timer);
  }, [waitUntil, refresh]);

  async function execute(operation: { input: Input; key: string }) {
    if (active.current || waitUntil) return;
    const alive = lifetime.current;
    active.current = true; setBusy(true); setError(""); setResult(null); setPending(operation);
    let acknowledged = false;
    try {
      const value = await send(operation.input, operation.key);
      if (!alive.active) return;
      acknowledged = true; setPending(null); setConflict(false); setResult({ value, input: operation.input });
    } catch (cause) {
      if (!alive.active) return;
      const failure = cause as Partial<ApiError> & { status?: number; retryAfterMs?: number | null };
      const code = failure?.error?.code;
      setError(errorMessage(cause, "The result is unconfirmed. Retry the same action to reconcile its original submission."));
      if (code === "operationInProgress" || code === "rateLimited") {
        if (code === "rateLimited") setPending(null);
        setWaitUntil(Date.now() + (failure.retryAfterMs ?? (code === "rateLimited" ? 60000 : 2000)));
      } else if ((failure?.status !== undefined && failure.status < 500) ||
        ["staleVersion", "topicLimit", "topicNameConflict", "alreadyAccepted", "ineligibleRecord", "aiUnavailable", "invalidAiOutput"].includes(code ?? "")) {
        setPending(null); if (code === "staleVersion") setConflict(true);
        await refresh();
      }
    } finally {
      if (alive.active) { active.current = false; setBusy(false); }
    }
    if (acknowledged && alive.active) await refresh();
  }
  return { pending, result, busy, error, conflict, waiting: waitUntil > 0,
    locked: busy || pending !== null || waitUntil > 0,
    submit: (input: Input) => { if (!pending) void execute({ input, key: crypto.randomUUID() }); },
    retry: () => { if (pending) void execute(pending); },
    confirmChanges: () => { setConflict(false); setError(""); } };
}
