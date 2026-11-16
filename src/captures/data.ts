import "server-only";
import type { Capture, CreateCaptureRequest, RecordType } from "../types/api";
import { invalid, ProjectError, uuid, type Identity } from "../projects/http";
import { requireRow, utc } from "../projects/rows";
import { typeLabels } from "../workspace-fields";

export const fields = "id,project_id,raw_text,hint_mode,type_hint,created_at";

type CaptureRow = { id: string; project_id: string; created_at: string; raw_text: string;
  hint_mode: Capture["hintMode"]; type_hint: RecordType | null };

export function captureFromRow(row: CaptureRow): Capture {
  const hint = row.hint_mode === "auto" ? { hintMode: row.hint_mode, typeHint: null } :
    { hintMode: row.hint_mode, typeHint: requireRow(row.type_hint) };
  return { id: row.id, projectId: row.project_id, createdAt: utc(row.created_at), rawText: row.raw_text, ...hint };
}

export async function ownedProject(user: Identity, projectId: string) {
  if (!uuid.test(projectId)) invalid("Invalid project ID.", "projectId");
  const { data, error } = await user.client.from("projects").select("id").eq("owner_id", user.id).eq("id", projectId).maybeSingle();
  if (error) throw error;
  requireRow(data);
}

type CaptureBody = CreateCaptureRequest["body"] & { hintMode: Capture["hintMode"]; typeHint: RecordType | null };

export async function captureInput(request: Request): Promise<CaptureBody> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") invalid("Use application/json.");
  let body;
  try { body = await request.json(); } catch { invalid("Invalid JSON body."); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some(key => !["rawText", "hintMode", "typeHint"].includes(key))) invalid("Unexpected capture fields.");
  const { rawText, hintMode = "auto", typeHint = null } = body;
  if (typeof rawText !== "string" || !rawText.trim() || [...rawText].length > 5000 ||
    !rawText.isWellFormed() || rawText.includes("\0")) invalid("Enter 1–5000 characters of capture text.", "rawText");
  if (hintMode === "auto" && typeHint === null) return { rawText, hintMode, typeHint };
  if ((hintMode === "prefer" || hintMode === "locked") && typeof typeHint === "string" && Object.hasOwn(typeLabels, typeHint)) {
    return { rawText, hintMode, typeHint: typeHint as RecordType };
  }
  return invalid("Invalid type hint combination.", "hintMode");
}

export function databaseError(error: {code: string}): never {
  if (error.code === "PT404" || error.code === "23503") throw new ProjectError(404, "notFound", "Resource not found.");
  if (error.code === "PT409") throw new ProjectError(409, "idempotencyConflict", "Submission key already used for different capture content.");
  throw error;
}
