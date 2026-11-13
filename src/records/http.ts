import "server-only";
import { createHash } from "node:crypto";
import { invalid, ProjectError, queryParams, uuid, type Identity } from "../projects/http";
import { requireRow } from "../projects/rows";

export function identifier(value: string | null) {
  if (!value || !uuid.test(value)) invalid("A UUID is required.");
  return value.toLowerCase();
}

export function optionalCaptureId(fields: Record<string,unknown>) {
  if (fields.captureId !== undefined && fields.captureId !== null) {
    if (typeof fields.captureId !== "string") invalid("Invalid capture ID.","captureId");
    fields.captureId = identifier(fields.captureId);
  }
}

export async function body(request: Request, allowed: string[]) {
  queryParams(request, []);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") invalid("Use application/json.");
  let value;
  try { value = await request.json(); } catch { invalid("Invalid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !allowed.includes(k))) invalid("Unexpected request fields.");
  return value;
}

export function reviewError(error: {code: string; message: string}): never {
  if (error.code === "PT404" || error.code === "23503") throw new ProjectError(404, "notFound", "Resource not found.");
  if (["PT400","23514","23502","22P02","22023","22P05"].includes(error.code)) invalid("Check the reviewed fields, Type lock and Decision confirmation.");
  if (error.code === "PT409") {
    if (error.message === "alreadyAccepted") throw new ProjectError(409,"alreadyAccepted","This proposal has already been accepted.");
    if (error.message === "staleVersion") throw new ProjectError(409,"staleVersion","The saved review changed. Reopen it to see the current status.");
    throw new ProjectError(409,"idempotencyConflict","This submission key was already used for different content.");
  }
  throw error;
}

export async function ownedRun(user: Identity, projectId: string, runId: string) {
  identifier(projectId);
  const {data,error} = await user.client.from("organizations").select("capture_id,captures!inner(hint_mode,projects!inner(catalog_version))")
    .eq("owner_id",user.id).eq("project_id",projectId).eq("capture_id",identifier(runId)).maybeSingle();
  if (error) throw error;
  return requireRow(data);
}

export function collectionKey(name: string, filters: unknown[]) {
  return name + ":" + createHash("sha256").update(JSON.stringify(filters)).digest("hex");
}

export async function review(request: Request, user: Identity, projectId: string, captureId: string, operation: "review" | "accept") {
  const input = await body(request, operation === "accept" ? ["items"] : ["items","expectedCatalogVersion"]);
  const key = identifier(request.headers.get("Idempotency-Key"));
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > (operation === "accept" ? 6 : 100)) invalid("Invalid review item count.");
  if (operation === "review" && (!Number.isInteger(input.expectedCatalogVersion) || input.expectedCatalogVersion < 1)) invalid("A catalog version is required.");
  // Normalize v1 fields with trim semantics before fingerprinting a receipt.
  const seen = new Set<string>();
  for (const item of input.items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) invalid("Invalid review item.");
    const idField = operation === "accept" ? "suggestionId" : "proposalId";
    if (typeof item[idField] !== "string") invalid("Invalid proposal ID.",idField);
    item[idField] = identifier(item[idField]);
    if (seen.has(item[idField])) invalid("Duplicate proposal ID.",idField);
    seen.add(item[idField]);
    const fields = operation === "accept" ? item : item.fields;
    if (operation === "review" && fields?.topicId != null) {
      if (typeof fields.topicId !== "string") invalid("Invalid Topic ID.","topicId");
      fields.topicId = identifier(fields.topicId);
    }
    if (fields && typeof fields === "object") for (const key of ["title","topic"]) {
      if (typeof fields[key] === "string") fields[key] = fields[key].trim();
    }
  }
  const result = operation === "review" ? await user.client.rpc("review_organization_run",{p_project:projectId,p_run:captureId,p_key:key,p_input:input}) : await user.client.rpc("review_capture", {p_project: projectId,p_capture: captureId,p_operation: operation,
    p_key: key,p_items: input.items,p_catalog: input.expectedCatalogVersion ?? null});
  if (result.error) reviewError(result.error);
  return result.data;
}
