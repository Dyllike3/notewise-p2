import "server-only";
import { invalid, json, noBody, ProjectError, projectRequest, queryParams } from "../projects/http";
import { body, identifier, reviewError } from "../records/http";

type Context = { params: Promise<{ projectId: string; topicId?: string }> };
type Operation = "create" | "rename" | "merge" | "map";

const fields = {
  create: ["name", "expectedCatalogVersion"],
  rename: ["name", "expectedCatalogVersion", "expectedVersion"],
  merge: ["destinationId", "expectedCatalogVersion", "previewToken", "confirm"],
  map: ["legacyLabel", "topicId", "expectedCatalogVersion"],
};

function topicError(error: { code: string; message: string }): never {
  if (error.code === "PT409" && error.message === "topicLimit") {
    throw new ProjectError(409,"topicLimit","The Project already has four active Topics.");
  }
  if (error.code === "PT409" && error.message === "topicNameConflict") {
    throw new ProjectError(409,"topicNameConflict","A Topic with that name already exists.","name");
  }
  if (error.code === "PT409" && error.message === "staleVersion") {
    throw new ProjectError(409,"staleVersion","Reload the catalog or request a fresh merge preview.");
  }
  if (error.code === "PT400") invalid("Check the Topic fields, versions and merge confirmation.");
  return reviewError(error);
}

export function mutateTopic(operation: Operation) {
  return (request: Request, context: Context) => projectRequest(request, async user => {
    const {projectId,topicId} = await context.params;
    const input = await body(request,fields[operation]);
    for (const field of fields[operation]) {
      const value = input[field];
      if (field === "confirm") {
        if (value !== true) invalid("Confirm the merge.",field);
      } else if (field.startsWith("expected")) {
        if (!Number.isSafeInteger(value) || value < 1) invalid("Use a positive version.",field);
      } else {
        if (typeof value !== "string" || !value.trim() || !value.isWellFormed() || value.includes("\0")) invalid("Invalid text.",field);
        if (field.endsWith("Id")) input[field] = identifier(value);
        if (field === "name") input[field] = value.trim();
        if (["name","legacyLabel"].includes(field) && [...input[field]].length > 120) invalid("Use at most 120 characters.",field);
      }
    }
    const {data,error} = await user.client.rpc("mutate_topic",{p_project:identifier(projectId),p_operation:operation,
      p_source:topicId ? identifier(topicId) : null,p_key:identifier(request.headers.get("Idempotency-Key")),p_body:input});
    if (error) topicError(error);
    return json({data},operation === "create" ? 201 : 200);
  });
}

export function catalog(request: Request, context: Context) {
  return projectRequest(request, async user => {
    queryParams(request,[]);
    await noBody(request);
    const {data,error} = await user.client.rpc("topic_catalog",{p_project:identifier((await context.params).projectId)});
    if (error) topicError(error);
    return json({data});
  });
}

export function mergePreview(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const {projectId,topicId} = await context.params;
    const params = queryParams(request,["destinationId"]);
    await noBody(request);
    const {data,error} = await user.client.rpc("topic_merge_preview",{p_project:identifier(projectId),
      p_source:identifier(topicId ?? null),p_destination:identifier(params.get("destinationId"))});
    if (error) topicError(error);
    return json({data});
  });
}

function afterLabel(cursor: string | null, owner: string, project: string): string | null {
  if (cursor === null) return null;
  if (!/^[\w-]{1,2048}$/.test(cursor)) invalid("Invalid legacy label cursor.","cursor");
  const buffer = Buffer.from(cursor,"base64url");
  let parts: unknown;
  try { parts = JSON.parse(buffer.toString()); } catch { invalid("Invalid legacy label cursor.","cursor"); }
  if (buffer.toString("base64url") !== cursor || !Array.isArray(parts) || parts.length !== 4 ||
    parts[0] !== "legacyLabels" || parts[1] !== owner || parts[2] !== project ||
    typeof parts[3] !== "string" || !parts[3].trim() || [...parts[3]].length > 120 ||
    !parts[3].isWellFormed() || parts[3].includes("\0")) invalid("Invalid legacy label cursor.","cursor");
  return parts[3];
}

export function legacyLabels(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const project = identifier((await context.params).projectId);
    const params = queryParams(request,["limit","cursor"]);
    await noBody(request);
    const raw = params.get("limit") ?? "25";
    const limit = Number(raw);
    if (!/^\d+$/.test(raw) || limit < 1 || limit > 100) invalid("Use a limit from 1 to 100.","limit");
    const {data,error} = await user.client.rpc("legacy_topic_labels",{p_project:project,
      p_after:afterLabel(params.get("cursor"),user.id,project),p_limit:limit+1});
    if (error) topicError(error);
    const rows = data.slice(0,limit);
    const nextCursor = data.length > limit ? Buffer.from(JSON.stringify(["legacyLabels",user.id,project,rows[limit-1].label])).toString("base64url") : null;
    return json({data:rows,nextCursor});
  });
}
