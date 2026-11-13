"use client";

import type { Catalog, ConfirmMerge, CreateTopic, ListLegacyLabelsResponse, MapLegacy, MergePreview, RenameTopic, UUID } from "../types/api";
import { request } from "./project-workspace-client";

const projectPath = (id: UUID) => "/api/v2/projects/" + encodeURIComponent(id);
const topics = (projectId: UUID) => projectPath(projectId) + "/topics";
const topic = (projectId: UUID, id: UUID) => topics(projectId) + "/" + encodeURIComponent(id);
const retry = (key: UUID) => ({ "Idempotency-Key": key });

export const topicClient = {
  list(projectId: UUID) {
    return request<{data: Catalog}>(topics(projectId));
  },
  create(projectId: UUID, body: CreateTopic, key: UUID) {
    return request<{data: Catalog}>(topics(projectId),"POST",body,retry(key));
  },
  rename(projectId: UUID, id: UUID, body: RenameTopic, key: UUID) {
    return request<{data: Catalog}>(topic(projectId,id),"PATCH",body,retry(key));
  },
  previewMerge(projectId: UUID, sourceId: UUID, destinationId: UUID) {
    return request<{data: MergePreview}>(topic(projectId,sourceId) + "/merge-preview?" + new URLSearchParams({destinationId}));
  },
  merge(projectId: UUID, sourceId: UUID, body: ConfirmMerge, key: UUID) {
    return request<{data: Catalog}>(topic(projectId,sourceId) + "/merge","POST",body,retry(key));
  },
  legacyLabels(projectId: UUID, query: {cursor?: string; limit?: number} = {}) {
    const params = new URLSearchParams();
    if (query.cursor !== undefined) params.set("cursor",query.cursor);
    if (query.limit !== undefined) params.set("limit",String(query.limit));
    return request<ListLegacyLabelsResponse>(projectPath(projectId) + "/legacy-topic-labels" + (params.size ? "?" + params : ""));
  },
  mapLegacy(projectId: UUID, body: MapLegacy, key: UUID) {
    return request<{data: {mappedRecords: number}}>(projectPath(projectId) + "/legacy-topic-labels/map","POST",body,retry(key));
  },
};
