"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiError } from "../types/api";
import { useWorkspaceClient } from "./workspace-context";

type Page<T> = { data: T[]; nextCursor: string | null };
type Result<T> = T | Promise<T>;

// Synchronous mock reads and asynchronous HTTP reads use the same wire format.
export function allPages<T>(readPage: (cursor?: string) => Result<Page<T>>): Result<T[]> {
  const first = readPage();
  if (!(first instanceof Promise) && first.nextCursor === null) return first.data;
  return (async () => {
    let page = await first;
    const rows = [...page.data];
    while (page.nextCursor !== null) {
      page = await readPage(page.nextCursor);
      rows.push(...page.data);
    }
    return rows;
  })();
}

export function errorMessage(cause: unknown, fallback: string) {
  const message = (cause as Partial<ApiError> | null)?.error?.message;
  return typeof message === "string" ? message : fallback;
}

export function useProjects(revision: number) {
  const client = useWorkspaceClient();
  const load = useCallback(() => allPages(cursor => client.listProjects({ query: { cursor } })), [client]);
  return useWorkspaceData(load, revision);
}

type Load<T> = { state: "loading"; data?: T } | { state: "ready"; data: T } | { state: "error"; message: string; data?: T };

export function useWorkspaceData<T>(load: () => Result<T>, revision: number): Load<T> {
  const [result, setResult] = useState<Load<T> & { source?: typeof load }>({ state: "loading" });
  useEffect(() => {
    let current = true;
    function read() {
      const success = (data: T) => { if (current) setResult({ state: "ready", data, source: load }); };
      // Keep mounted cards and their drafts while revalidating the same collection.
      function retainData(next: Extract<Load<T>, { state: "loading" | "error" }>) {
        if (current) setResult(previous => ({
          ...next, source: load, data: previous.source === load ? previous.data : undefined,
        }));
      }
      const failure = (cause: unknown) => {
        retainData({ state: "error", message: errorMessage(cause, "Unable to load workspace data. Try again.") });
      };
      try {
        const data = load();
        if (data instanceof Promise) {
          retainData({ state: "loading" });
          data.then(success, failure);
        } else success(data);
      } catch (cause) {
        failure(cause);
      }
    }
    read();
    return () => { current = false; };
  }, [load, revision]);
  return result.source === load ? result : { state: "loading" };
}
