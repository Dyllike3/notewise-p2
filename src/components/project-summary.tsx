"use client";
import { summaryClient } from "../api/summary-client";
export type ProjectSummaryClient = typeof summaryClient;
export function ProjectSummary(_props: { projectId: string; userId: string; client?: ProjectSummaryClient }) {
  return <p>Summary is not available yet.</p>;
}
