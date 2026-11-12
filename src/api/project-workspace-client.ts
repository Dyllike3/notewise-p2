"use client";

import type { ApiError, CreateProjectResponse, DeleteProjectResponse, ListProjectsResponse, UpdateProjectResponse } from "../types/api";
import type { WorkspaceClient } from "./workspace-client";
import { createMockWorkspaceClient } from "./mock-workspace-client";

const projects = "/api/v1/projects";

async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, credentials: "same-origin", cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error: ApiError | null = await response.json().catch(() => null);
    if (error?.error?.message) throw error;
    throw new Error("Project request failed.");
  }
  return response.json();
}

export function createProjectWorkspaceClient(userId: string): WorkspaceClient {
  const ownedIds = new Set<string>();
  const mock = createMockWorkspaceClient(userId, ownedIds);
  return {
    listCaptures: mock.listCaptures,
    listRecords: mock.listRecords,
    createCapture: mock.createCapture,
    async listProjects({ query }) {
      const params = new URLSearchParams();
      if (query?.cursor !== undefined) params.set("cursor", query.cursor);
      if (query?.limit !== undefined) params.set("limit", String(query.limit));
      const result = await request<ListProjectsResponse>(projects + (params.size ? "?" + params : ""));
      if (query?.cursor === undefined) ownedIds.clear();
      for (const project of result.data) ownedIds.add(project.id);
      return result;
    },
    async createProject({ body }) {
      const result = await request<CreateProjectResponse>(projects, "POST", body);
      ownedIds.add(result.data.id);
      return result;
    },
    updateProject({ path, body }) {
      return request<UpdateProjectResponse>(projects + "/" + encodeURIComponent(path.projectId), "PATCH", body);
    },
    async deleteProject({ path, query }) {
      const url = projects + "/" + encodeURIComponent(path.projectId) + "?confirm=" + query.confirm;
      const result = await request<DeleteProjectResponse>(url, "DELETE");
      ownedIds.delete(result.data.id);
      mock.forgetProject(result.data.id);
      return result;
    },
  };
}
