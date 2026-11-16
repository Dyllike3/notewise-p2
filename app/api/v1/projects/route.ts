import { encodeCursor, json, noBody, pageOptions, projectBody, projectRequest, queryParams } from "../../../../src/projects/http";
import { fields, projectFromRow } from "../../../../src/projects/rows";

export function GET(request: Request) {
  return projectRequest(request, async ({ id, client }) => {
    await noBody(request);
    const { limit, after } = pageOptions(request, id);
    let select = client.from("projects").select(fields).eq("owner_id", id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
    if (after) {
      select = select.or(`created_at.lt.${after.createdAt},and(created_at.eq.${after.createdAt},id.lt.${after.id})`);
    }
    const { data, error } = await select;
    if (error) throw error;
    const projects = data.slice(0, limit).map(projectFromRow);
    return json({ data: projects, nextCursor: data.length > limit ? encodeCursor(id, projects[limit - 1]) : null });
  });
}

export function POST(request: Request) {
  return projectRequest(request, async ({ id, client }) => {
    queryParams(request, []);
    const body = await projectBody(request, true);
    const { data, error } = await client.from("projects").insert({ owner_id: id, ...body }).select(fields).single();
    if (error) throw error;
    return json({ data: projectFromRow(data) }, 201);
  });
}
