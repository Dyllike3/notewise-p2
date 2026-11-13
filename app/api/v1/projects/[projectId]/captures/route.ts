import { captureFromRow, captureInput, databaseError, fields, ownedProject } from "../../../../../../src/captures/data";
import { encodeCursor, invalid, json, noBody, pageOptions, projectRequest, queryParams, uuid } from "../../../../../../src/projects/http";

type Context = RouteContext<"/api/v1/projects/[projectId]/captures">;

export function GET(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const { projectId } = await context.params;
    await ownedProject(user, projectId);
    await noBody(request);
    const collection = "captures/" + projectId.toLowerCase();
    const { limit, after } = pageOptions(request, user.id, collection);
    let list = user.client.from("captures").select(fields).eq("owner_id", user.id).eq("project_id", projectId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
    if (after) list = list.or(`created_at.lt.${after.createdAt},and(created_at.eq.${after.createdAt},id.lt.${after.id})`);
    const { data, error } = await list;
    if (error) throw error;
    const rows = data.slice(0, limit).map(captureFromRow);
    return json({ data: rows, nextCursor: data.length > limit ? encodeCursor(user.id, rows[limit - 1], collection) : null });
  });
}

export function POST(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const { projectId } = await context.params;
    await ownedProject(user, projectId);
    queryParams(request, []);
    const key = request.headers.get("idempotency-key");
    if (!key || !uuid.test(key)) invalid("Provide a UUID submission key.", "Idempotency-Key");
    const body = await captureInput(request);
    const { data, error } = await user.client.rpc("save_capture", {
      p_project: projectId, p_key: key, p_raw: body.rawText, p_mode: body.hintMode, p_type: body.typeHint,
    }).select(fields).single();
    if (error) databaseError(error);
    return json({ data: captureFromRow(data) }, 201);
  });
}
