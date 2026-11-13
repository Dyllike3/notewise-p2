"use client";

import type { ApiError, ListRecordsResponse, CreateCaptureResponse, ListCapturesResponse, OrganizeCaptureResponse, CreateProjectResponse, DeleteProjectResponse, ListProjectsResponse, UpdateProjectResponse } from "../types/api";
import type { WorkspaceClient } from "./workspace-client";


const projects = "/api/v1/projects";

export async function request<T>(url: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method, credentials: "same-origin", cache: "no-store",
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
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
  if (!userId) throw new Error("An authenticated workspace is required.");
  return {
    listCaptures({ path, query }) {
      const params = new URLSearchParams();
      if (query?.cursor !== undefined) params.set("cursor", query.cursor);
      if (query?.limit !== undefined) params.set("limit", String(query.limit));
      return request<ListCapturesResponse>(projects + "/" + encodeURIComponent(path.projectId) + "/captures" + (params.size ? "?" + params : ""));
    },
    listRecords({path,query}) {
      const params = new URLSearchParams();
      for (const [key,value] of Object.entries(query ?? {})) if (value !== undefined) params.set(key,String(value));
      return request<ListRecordsResponse>(projects + "/" + encodeURIComponent(path.projectId) + "/records" + (params.size ? "?" + params : ""));
    },
    createCapture({ path, body, headers }) {
      return request<CreateCaptureResponse>(projects + "/" + encodeURIComponent(path.projectId) + "/captures", "POST", body, headers);
    },
    organizeCapture({ path }) {
      return request<OrganizeCaptureResponse>("/api/v1/captures/" + encodeURIComponent(path.captureId) + "/organize", "POST");
    },
    async listProjects({ query }) {
      const params = new URLSearchParams();
      if (query?.cursor !== undefined) params.set("cursor", query.cursor);
      if (query?.limit !== undefined) params.set("limit", String(query.limit));
      const result = await request<ListProjectsResponse>(projects + (params.size ? "?" + params : ""));
      return result;
    },
    async createProject({ body }) {
      const result = await request<CreateProjectResponse>(projects, "POST", body);
      return result;
    },
    updateProject({ path, body }) {
      return request<UpdateProjectResponse>(projects + "/" + encodeURIComponent(path.projectId), "PATCH", body);
    },
    async deleteProject({ path, query }) {
      const url = projects + "/" + encodeURIComponent(path.projectId) + "?confirm=" + query.confirm;
      const result = await request<DeleteProjectResponse>(url, "DELETE");
      return result;
    },
  };
}
