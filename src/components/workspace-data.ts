"use client";

import { useEffect, useState } from "react";
import type { ApiError } from "../types/api";
import { workspaceClient } from "../api/workspace-client";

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

export function listProjects() {
  return allPages(cursor => workspaceClient.listProjects({ query: { cursor } }));
}

type Load<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error"; message: string };

export function useWorkspaceData<T>(load: () => Result<T>, revision: number): Load<T> {
  const [result, setResult] = useState<Load<T>>({ state: "loading" });
  useEffect(() => {
    let current = true;
    function read() {
      const success = (data: T) => { if (current) setResult({ state: "ready", data }); };
      const failure = (cause: unknown) => {
        if (current) setResult({ state: "error", message: errorMessage(cause, "Unable to load workspace data. Try again.") });
      };
      try {
        const data = load();
        if (data instanceof Promise) {
          setResult({ state: "loading" });
          data.then(success, failure);
        } else success(data);
      } catch (cause) {
        failure(cause);
      }
    }
    read();
    return () => { current = false; };
  }, [load, revision]);
  return result;
}
