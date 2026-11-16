import { projectRequest, json } from "../../../../../../src/projects/http";
import { requireRow } from "../../../../../../src/projects/rows";
import { identifier, review } from "../../../../../../src/records/http";

export function POST(request: Request, context: RouteContext<"/api/v1/captures/[captureId]/accept">) {
  return projectRequest(request, async user => {
    const captureId = identifier((await context.params).captureId);
    const source = await user.client.from("captures").select("project_id").eq("owner_id",user.id).eq("id",captureId).maybeSingle();
    if (source.error) throw source.error;
    const data = await review(request,user,requireRow(source.data).project_id,captureId,"accept");
    return json({ data },201);
  });
}
