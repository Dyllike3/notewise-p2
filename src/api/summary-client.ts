"use client";
import type { Grouping, ListOverviewResponse, Summary, UUID } from "../types/api";
import { request } from "./project-workspace-client";

const base = (id: UUID) => "/api/v2/projects/" + encodeURIComponent(id);

export const summaryClient = {
  overview(projectId: UUID, groupBy: Grouping, page: {limit?: number; cursor?: string} = {}) {
    const params = new URLSearchParams({groupBy});
    if (page.limit !== undefined) params.set("limit", String(page.limit));
    if (page.cursor !== undefined) params.set("cursor", page.cursor);
    return request<ListOverviewResponse>(base(projectId) + "/overview?" + params);
  },
  get(projectId: UUID) {
    return request<{data: Summary | null}>(base(projectId) + "/summary");
  },
  refresh(projectId: UUID, key: UUID) {
    return request<{data: Summary}>(base(projectId) + "/summary/refresh", "POST", undefined, {"Idempotency-Key": key});
  },
};
