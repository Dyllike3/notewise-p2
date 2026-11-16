"use client";

import type { runClient } from "../api/run-client";
import type { WorkspaceClient } from "../api/workspace-client";

export type OrganizationClient = {
  runs: Pick<typeof runClient, "start" | "list" | "get" | "targets" | "advance" | "proposals">;
  sources: Pick<WorkspaceClient, "listCaptures" | "listRecords">;
};

// Minimal rendering harness for behavior-first development.
export function OrganizationRuns(_props: { projectId: string; userId: string; client?: OrganizationClient }) {
  return <p>Organization runs are not available yet.</p>;
}
