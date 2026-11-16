"use client";

import { summaryClient } from "../api/summary-client";
import { topicClient } from "../api/topic-client";

export const overviewClient = { overview: summaryClient.overview, catalog: topicClient.list };
export type OverviewClient = typeof overviewClient;

// Minimal rendering harness for the first behavior tests.
export function ProjectOverview(_props: { projectId: string; client?: OverviewClient }) {
  return <p>Overview not available yet.</p>;
}
