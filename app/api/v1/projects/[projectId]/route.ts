import { invalid, json, noBody, projectBody, projectRequest, queryParams, uuid } from "../../../../../src/projects/http";
import { fields, projectFromRow, requireRow } from "../../../../../src/projects/rows";

type Context = RouteContext<"/api/v1/projects/[projectId]">;

async function projectId(context: Context) {
  const { projectId } = await context.params;
  if (!uuid.test(projectId)) invalid("Invalid project ID.", "projectId");
  return projectId;
}

export function PATCH(request: Request, context: Context) {
  return projectRequest(request, async ({ id, client }) => {
    queryParams(request, []);
    const target = await projectId(context);
    const body = await projectBody(request, false);
    const { data, error } = await client.from("projects").update(body)
      .eq("owner_id", id).eq("id", target).select(fields).maybeSingle();
    if (error) throw error;
    return json({ data: projectFromRow(requireRow(data)) });
  });
}

export function DELETE(request: Request, context: Context) {
  return projectRequest(request, async ({ id, client }) => {
    await noBody(request);
    const target = await projectId(context);
    if (queryParams(request, ["confirm"]).get("confirm") !== "true") invalid("Confirm project deletion.", "confirm");
    const { data, error } = await client.from("projects").delete()
      .eq("owner_id", id).eq("id", target).select("id").maybeSingle();
    if (error) throw error;
    return json({ data: requireRow(data) });
  });
}
