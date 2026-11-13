import { json, noBody, projectRequest, queryParams } from "../../../../../../src/projects/http";
import { identifier } from "../../../../../../src/records/http";
import { requireRow } from "../../../../../../src/projects/rows";

export function GET(request: Request, context: RouteContext<"/api/v2/projects/[projectId]/topics">) {
  return projectRequest(request, async user => {
    queryParams(request, []);
    await noBody(request);
    const id = identifier((await context.params).projectId);
    const result = await user.client.from("projects")
      .select("catalog_version,topics:project_topics(id,projectId:project_id,name,version)")
      .eq("owner_id",user.id).eq("id",id).maybeSingle();
    if (result.error) throw result.error;
    const project = requireRow(result.data);
    const topics = project.topics.sort((a,b)=>a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
    return json({data:{version:project.catalog_version,maxActive:4,topics}});
  });
}
