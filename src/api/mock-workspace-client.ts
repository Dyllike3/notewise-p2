"use client";

import type * as Api from "../types/api";
import { projectFieldError, typeLabels } from "../workspace-fields";

import type { WorkspaceClient } from "./workspace-client";

const accountPrefix = "notewise.workspace.mock.v2.";

// After sign-out remove account data from this shared tab, including from
// storage inspection. Leave unrelated and legacy anonymous entries alone.
export function clearInactiveWorkspaces(currentUserId?: string) {
  const keep = currentUserId ? accountPrefix + currentUserId : null;
  try {
    const storage = window.sessionStorage;
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (key?.startsWith(accountPrefix) && key !== keep) storage.removeItem(key);
    }
  } catch {
    // Browsers may block all storage. Scoped reads still fail closed.
  }
}

interface Store {
  projects: Api.Project[];
  captures: Api.Capture[];
  records: Api.RecordItem[];
  captureKeys: { projectId: string; key: string; captureId: string }[];
}

function fail(code: Api.ApiErrorCode, message: string): never {
  const response: Api.ApiError = { error: { code, message } };
  throw response;
}

function read(storageKey: string): Store {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw === null) return { projects: [], captures: [], records: [], captureKeys: [] };
    const store = JSON.parse(raw);
    if ([store.projects, store.captures, store.records, store.captureKeys].every(Array.isArray)) return store;
  } catch {
    // Report unavailable and malformed browser storage in the same recoverable state.
  }
  return fail("internalError", "Unable to read mock data in this tab. Try again.");
}

function write(storageKey: string, store: Store) {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    fail("internalError", "Unable to confirm the change in this tab. Try again.");
  }
}

function findProject(store: Store, id: string) {
  return store.projects.find(project => project.id === id) ?? fail("notFound", "Project not found in this tab.");
}

function projectText(field: "name" | "description", value: string) {
  const error = projectFieldError(field, value);
  if (error) fail("validationError", error);
  return value.trim();
}

function captureHint(body: Api.CreateCaptureRequest["body"]) {
  if (body.hintMode === "prefer" || body.hintMode === "locked") {
    if (!Object.hasOwn(typeLabels, body.typeHint)) fail("validationError", "Choose a valid record type.");
    return { hintMode: body.hintMode, typeHint: body.typeHint };
  }
  if ((body.hintMode !== undefined && body.hintMode !== "auto") || body.typeHint != null) {
    fail("validationError", "Invalid type hint.");
  }
  return { hintMode: "auto" as const, typeHint: null };
}

function page<T extends { id: string; createdAt: string }>(
  rows: T[], query: Api.ListProjectsRequest["query"], scope: string,
) {
  const limit = query?.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail("validationError", "Invalid page size.");
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  let start = 0;
  if (query?.cursor !== undefined) {
    let cursor;
    try {
      cursor = JSON.parse(query.cursor);
    } catch {
      fail("validationError", "Invalid page cursor.");
    }
    if (!Array.isArray(cursor) || cursor.length !== 3 || cursor[0] !== scope ||
        typeof cursor[1] !== "string" || typeof cursor[2] !== "string") {
      fail("validationError", "Invalid page cursor.");
    }
    const index = sorted.findIndex(row => row.createdAt < cursor[1] ||
      (row.createdAt === cursor[1] && row.id < cursor[2]));
    start = index === -1 ? sorted.length : index;
  }
  const data = sorted.slice(start, start + limit);
  const last = data.at(-1);
  const nextCursor = last && start + limit < sorted.length ? JSON.stringify([scope, last.createdAt, last.id]) : null;
  return { data, nextCursor };
}

function removeProjectData(store: Store, id: string) {
  store.projects = store.projects.filter(project => project.id !== id);
  store.captures = store.captures.filter(capture => capture.projectId !== id);
  store.records = store.records.filter(record => record.projectId !== id);
  store.captureKeys = store.captureKeys.filter(receipt => receipt.projectId !== id);
}

export function createMockWorkspaceClient(userId: string, persistedProjects?: ReadonlySet<string>) {
  const storageKey = accountPrefix + userId;
  function requireParent(store: Store, id: string) {
    if (!persistedProjects) return findProject(store, id).id;
    if (!persistedProjects.has(id)) fail("notFound", "Project not found.");
    return id;
  }
  function forgetProject(id: string) {
    try {
      const store = read(storageKey);
      removeProjectData(store, id);
      write(storageKey, store);
    } catch {
      // The real deletion succeeded. Its unique project ID is no longer accessible.
    }
  }
  return {
    listProjects({ query }: Api.ListProjectsRequest): Api.ListProjectsResponse {
      return page(read(storageKey).projects, query, "projects");
    },
    createProject({ body }: Api.CreateProjectRequest): Api.CreateProjectResponse {
      const store = read(storageKey);
      const now = new Date().toISOString();
      const project: Api.Project = {
        id: crypto.randomUUID(), name: projectText("name", body.name),
        description: body.description == null ? null : projectText("description", body.description),
        createdAt: now, updatedAt: now,
      };
      store.projects.push(project);
      write(storageKey, store);
      return { data: project };
    },
    updateProject({ path, body }: Api.UpdateProjectRequest): Api.UpdateProjectResponse {
      const store = read(storageKey);
      const project = findProject(store, path.projectId);
      if (body.name === undefined && body.description === undefined) fail("validationError", "Provide a project change.");
      if (body.name !== undefined) project.name = projectText("name", body.name);
      if (body.description !== undefined) project.description = body.description === null ? null : projectText("description", body.description);
      project.updatedAt = new Date().toISOString();
      write(storageKey, store);
      return { data: project };
    },
    deleteProject({ path, query }: Api.DeleteProjectRequest): Api.DeleteProjectResponse {
      const store = read(storageKey);
      const id = findProject(store, path.projectId).id;
      if (query.confirm !== true) fail("validationError", "Confirm project deletion.");
      removeProjectData(store, id);
      write(storageKey, store);
      return { data: { id } };
    },
    listCaptures({ path, query }: Api.ListCapturesRequest): Api.ListCapturesResponse {
      const store = read(storageKey);
      requireParent(store, path.projectId);
      return page(store.captures.filter(c => c.projectId === path.projectId), query, "captures/" + path.projectId);
    },
    createCapture({ path, body, headers }: Api.CreateCaptureRequest): Api.CreateCaptureResponse {
      const store = read(storageKey);
      const projectId = requireParent(store, path.projectId);
      const { rawText } = body;
      if (!rawText.trim() || [...rawText].length > 5000) fail("validationError", "Capture text must contain 1–5000 characters.");
      const hint = captureHint(body);
      const key = headers["Idempotency-Key"];
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(key)) fail("validationError", "Invalid submission key.");
      const receipt = store.captureKeys.find(item => item.projectId === projectId && item.key === key);
      if (receipt) {
        const original = store.captures.find(c => c.id === receipt.captureId);
        if (original && original.rawText === rawText && original.hintMode === hint.hintMode && original.typeHint === hint.typeHint) {
          return { data: original };
        }
        fail("idempotencyConflict", "This submission key already belongs to a different capture.");
      }
      const capture: Api.Capture = { id: crypto.randomUUID(), projectId, createdAt: new Date().toISOString(), rawText, ...hint };
      store.captures.push(capture);
      store.captureKeys.push({ projectId, key, captureId: capture.id });
      write(storageKey, store);
      return { data: capture };
    },
    listRecords({ path, query }: Api.ListRecordsRequest): Api.ListRecordsResponse {
      const store = read(storageKey);
      requireParent(store, path.projectId);
      if (query?.topic !== undefined && query.unknownTopic) fail("validationError", "Choose one topic filter.");
      const keyword = query?.q?.trim().toLowerCase();
      const topic = query?.topic?.trim().toLowerCase();
      if (query?.q !== undefined && (!keyword || [...query.q.trim()].length > 200)) {
        fail("validationError", "Search text must contain 1–200 characters.");
      }
      if (query?.topic !== undefined && (!topic || [...query.topic.trim()].length > 120)) {
        fail("validationError", "Topic must contain 1–120 characters.");
      }
      const rows = store.records.filter(r => r.projectId === path.projectId &&
        (!query?.type || r.type === query.type) && (!query?.unknownTopic || r.topic === null) &&
        (topic === undefined || r.topic?.toLowerCase() === topic) &&
        (!keyword || r.title.toLowerCase().includes(keyword) || r.body.toLowerCase().includes(keyword)));
      return page(rows, query, JSON.stringify(["records", path.projectId, query?.type, query?.unknownTopic, topic, keyword]));
    },
    organizeCapture(): Api.OrganizeCaptureResponse {
      return fail("aiUnavailable", "AI organization is unavailable in mock storage.");
    },
    forgetProject,
  } satisfies WorkspaceClient & { forgetProject(id: string): void };
}
