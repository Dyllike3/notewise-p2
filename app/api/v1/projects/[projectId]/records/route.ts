import { ownedProject } from "../../../../../../src/captures/data";
import { encodeCursor, invalid, json, noBody, pageOptions, projectRequest } from "../../../../../../src/projects/http";
import { utc } from "../../../../../../src/projects/rows";
import { body, collectionKey, optionalCaptureId, reviewError } from "../../../../../../src/records/http";
import { typeLabels } from "../../../../../../src/workspace-fields";

type Context = RouteContext<"/api/v1/projects/[projectId]/records">;
export function GET(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const { projectId } = await context.params;
    await ownedProject(user,projectId);
    await noBody(request);
    const params = new URL(request.url).searchParams;
    const type = params.get("type"), topic = params.get("topic")?.trim() ?? null;
    const unknown = params.get("unknownTopic"), q = params.get("q")?.trim() ?? null;
    if (type !== null && !Object.hasOwn(typeLabels,type)) invalid("Invalid Type.","type");
    if (unknown !== null && (unknown !== "true" || topic !== null)) invalid("Invalid Topic filter.");
    if (topic !== null && (!topic || [...topic].length > 120 || topic.includes("\0"))) invalid("Invalid Topic.","topic");
    if (q !== null && (!q || [...q].length > 200 || q.includes("\0"))) invalid("Invalid search text.","q");
    const collection = collectionKey("records",[projectId,type,topic,unknown,q]);
    const {after,limit} = pageOptions(request,user.id,collection,["type","topic","unknownTopic","q"]);
    let list = user.client.rpc("find_reviewed_records",{p_project:projectId,p_type:type,p_topic:topic,p_unknown:unknown==="true",p_search:q})
      .select("id,projectId:project_id,captureId:capture_id,type,topic,title,body,sourceExcerpt:source_excerpt,typeLocked:type_locked,taskDone:task_done,version,createdAt:created_at,updatedAt:updated_at");
    if (after) list = list.or(`created_at.lt.${after.createdAt},and(created_at.eq.${after.createdAt},id.lt.${after.id})`);
    const result = await list.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1);
    if (result.error) reviewError(result.error);
    if (!Array.isArray(result.data)) throw new Error("Expected a record list.");
    const rows = result.data.slice(0,limit).map(row => ({...row,createdAt:utc(row.createdAt),updatedAt:utc(row.updatedAt)}));
    return json({data:rows,nextCursor:result.data.length>limit ? encodeCursor(user.id,rows[limit-1],collection) : null});
  });
}

export function POST(request: Request, context: Context) {
  return projectRequest(request, async user => {
    const {projectId} = await context.params;
    await ownedProject(user,projectId);
    const fields = await body(request,["type","topic","title","body","captureId","confirmDecision","unlockType"]);
    optionalCaptureId(fields);
    const result = await user.client.rpc("manual_record",{p_project:projectId,p_fields:fields});
    if (result.error) reviewError(result.error);
    return json({data:result.data},201);
  });
}
