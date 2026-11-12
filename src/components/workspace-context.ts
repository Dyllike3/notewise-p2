"use client";

import { createContext, useContext } from "react";
import type { WorkspaceClient } from "../api/workspace-client";

export const WorkspaceContext = createContext<WorkspaceClient | null>(null);

export function useWorkspaceClient() {
  const client = useContext(WorkspaceContext);
  if (!client) throw new Error("Missing authenticated workspace.");
  return client;
}
