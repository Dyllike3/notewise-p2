"use client";

import type { ApiError, ListRecordsResponse, CreateCaptureResponse, ListCapturesResponse, OrganizeCaptureResponse, CreateProjectResponse, DeleteProjectResponse, ListProjectsResponse, UpdateProjectResponse } from "../types/api";
import type { WorkspaceClient } from "./workspace-client";

const projects = "/api/v1/projects";

export class HttpRequestError extends Error implements ApiError {
  readonly error: ApiError["error"];
  constructor(envelope: ApiError, readonly status: number, readonly retryAfterMs: number | null) {
    super(envelope.error.message);
    this.name = "HttpRequestError";
    this.error = envelope.error;
  }
}

function retryDelay(value: string | null): number | null {
  if (value === null) return null;
  const delay = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : null;
}

export async function request<T>(url: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method, credentials: "same-origin", cache: "no-store",
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error: ApiError | null = await response.json().catch(() => null);
    throw new HttpRequestError(typeof error?.error?.message === "string" ? error :
      { error: { code: "internalError", message: "Project request failed." } },
      response.status, retryDelay(response.headers.get("Retry-After")));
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
    listProjects({ query }) {
      const params = new URLSearchParams();
      if (query?.cursor !== undefined) params.set("cursor", query.cursor);
      if (query?.limit !== undefined) params.set("limit", String(query.limit));
      return request<ListProjectsResponse>(projects + (params.size ? "?" + params : ""));
    },
    createProject({ body }) {
      return request<CreateProjectResponse>(projects, "POST", body);
    },
    updateProject({ path, body }) {
      return request<UpdateProjectResponse>(projects + "/" + encodeURIComponent(path.projectId), "PATCH", body);
    },
    deleteProject({ path, query }) {
      const url = projects + "/" + encodeURIComponent(path.projectId) + "?confirm=" + query.confirm;
      return request<DeleteProjectResponse>(url, "DELETE");
    },
  };
}
