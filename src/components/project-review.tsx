"use client";
import { runClient } from "../api/run-client";
import { topicClient } from "../api/topic-client";
import { summaryClient } from "../api/summary-client";

export const reviewClient = { runs: runClient, topics: topicClient, overview: summaryClient.overview };
export type ProjectReviewClient = typeof reviewClient;
export function ProjectReview(_props: { projectId: string; userId: string; initialRunId?: string; client?: ProjectReviewClient }) {
  return <p>Project review is not available yet.</p>;
}
