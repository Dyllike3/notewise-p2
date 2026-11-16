import "server-only";
import { authenticatedUser } from "../auth/server";
import type { ApiError, ApiErrorCode, CreateProjectRequest } from "../types/api";
import { projectFieldError } from "../workspace-fields";

export class ProjectError extends Error {
  constructor(readonly status: number, readonly code: ApiErrorCode, message: string, readonly field?: string) {
    super(message);
  }
}

export function invalid(message: string, field?: string): never {
  throw new ProjectError(400, "validationError", message, field);
}

export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

export type Identity = NonNullable<Awaited<ReturnType<typeof authenticatedUser>>>;

function hasSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const source = new URL(origin);
  if (origin !== source.origin || source.protocol !== new URL(request.url).protocol) return false;
  // NextRequest normalizes loopback IPs to localhost in its URL. Host retains
  // the authority addressed by the browser, including any non-default port.
  const host = request.headers.get("host")?.toLowerCase();
  const defaultPort = source.protocol === "https:" ? "443" : "80";
  return host === source.host || (!source.port && host === source.hostname + ":" + defaultPort);
}

export async function projectRequest(request: Request, handle: (user: Identity) => Promise<Response>) {
  try {
    const user = await authenticatedUser("write");
    if (!user) throw new ProjectError(401, "unauthenticated", "Sign in to access projects.");
    if (request.method !== "GET" && !hasSameOrigin(request)) {
      throw new ProjectError(403, "forbiddenOrigin", "A same-origin request is required.");
    }
    return await handle(user);
  } catch (cause) {
    const error = cause instanceof ProjectError ? cause : new ProjectError(500, "internalError", "Unable to complete the project request.");
    const body: ApiError = { error: { code: error.code, message: error.message, field: error.field } };
    const response = json(body, error.status);
    if (error.code === "operationInProgress") response.headers.set("Retry-After", "2");
    if (error.status === 429) response.headers.set("Retry-After", "60");
    return response;
  }
}

export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function queryParams(request: Request, allowed: string[]) {
  const query = new URL(request.url).searchParams;
  const seen = new Set<string>();
  for (const key of query.keys()) {
    if (!allowed.includes(key) || seen.has(key)) invalid("Unexpected or repeated query parameter.");
    seen.add(key);
  }
  return query;
}

export async function noBody(request: Request) {
  if (Number(request.headers.get("content-length")) > 0) invalid("No body is allowed.");
  // Next may wrap a bodyless DELETE in an empty stream.
  const reader = request.body?.getReader();
  if (!reader) return;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value.length) {
        void reader.cancel();
        invalid("No body is allowed.");
      }
    }
  } finally { reader.releaseLock(); }
}

export async function projectBody(request: Request, create: true): Promise<CreateProjectRequest["body"]>;
export async function projectBody(request: Request, create: false): Promise<Partial<CreateProjectRequest["body"]>>;
export async function projectBody(request: Request, create: boolean) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    invalid("Use application/json.");
  }
  let input;
  try { input = await request.json(); } catch { invalid("Invalid JSON body."); }
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid("Expected a project object.");
  const keys = Object.keys(input);
  if (!keys.length || keys.some(key => key !== "name" && key !== "description")) invalid("Provide only project fields.");
  if (create && !Object.hasOwn(input, "name")) invalid("A project name is required.", "name");
  const body: Partial<CreateProjectRequest["body"]> = {};
  for (const field of ["name", "description"] as const) {
    if (!Object.hasOwn(input, field)) continue;
    const value = input[field];
    if (field === "description" && value === null) { body.description = null; continue; }
    if (typeof value !== "string" || value.includes("\0") || !value.isWellFormed()) invalid("Invalid text.", field);
    const error = projectFieldError(field, value);
    if (error) invalid(error, field);
    body[field] = value.trim();
  }
  return body;
}

type Position = { createdAt: string; id: string };

export function encodeCursor(owner: string, last: Position, collection = "projects") {
  return Buffer.from(JSON.stringify([collection, owner, last.createdAt, last.id])).toString("base64url");
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value) ||
      value.startsWith("0000")) return false;
  const date = new Date(value);
  // Date normalizes February 31 and 24:00. PostgreSQL must never receive a
  // normalized or out-of-range cursor supplied by a caller.
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}

export function pageOptions(request: Request, owner: string, collection = "projects", filters: string[] = []) {
  const query = queryParams(request, ["limit", "cursor", ...filters]);
  const rawLimit = query.get("limit") ?? "25";
  const limit = Number(rawLimit);
  if (!/^\d+$/.test(rawLimit) || limit < 1 || limit > 100) invalid("Use a limit from 1 to 100.", "limit");
  const cursor = query.get("cursor");
  if (cursor === null) return { limit };
  if (cursor.length > 512 || !/^[\w-]+$/.test(cursor)) invalid("Invalid page cursor.", "cursor");
  const bytes = Buffer.from(cursor, "base64url");
  if (bytes.toString("base64url") !== cursor) invalid("Invalid page cursor.", "cursor");
  let value: unknown;
  try { value = JSON.parse(bytes.toString()); } catch { invalid("Invalid page cursor.", "cursor"); }
  if (!Array.isArray(value) || value.length !== 4 || value[0] !== collection || value[1] !== owner ||
      !validTimestamp(value[2]) || typeof value[3] !== "string" || !uuid.test(value[3])) {
    invalid("Invalid page cursor.", "cursor");
  }
  return { limit, after: { createdAt: value[2], id: value[3] } };
}
