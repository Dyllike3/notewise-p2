import { encodeCursor, invalid, json, noBody, pageOptions, projectRequest } from "../../../../../../../../src/projects/http";
import { utc } from "../../../../../../../../src/projects/rows";
import { collectionKey, ownedRun } from "../../../../../../../../src/records/http";
import type { CaptureProposal } from "../../../../../../../../src/types/api";

export function GET(request: Request, context: RouteContext<"/api/v2/projects/[projectId]/runs/[runId]/proposals">) {
  return projectRequest(request, async user => {
    const {projectId,runId} = await context.params;
    const run = await ownedRun(user,projectId,runId);
    await noBody(request);
    const status = new URL(request.url).searchParams.get("status");
    if (status !== null && !["pending","accepted","rejected","stale"].includes(status)) invalid("Invalid proposal status.");
    const collection = collectionKey("proposals",[projectId,runId,status]);
    const {after,limit} = pageOptions(request,user.id,collection,["status"]);
    let query = user.client.from("capture_suggestions").select("id,created_at,accepted_at,rejected_at,type,topic,title,body,source_excerpt,reason")
      .eq("owner_id",user.id).eq("project_id",projectId).eq("capture_id",runId);
    if (status === "stale") return json({data: [],nextCursor: null});
    if (status === "pending") query = query.is("accepted_at",null).is("rejected_at",null);
    if (status === "accepted" || status === "rejected") query = query.not(status + "_at","is",null);
    if (after) query = query.or(`created_at.lt.${after.createdAt},and(created_at.eq.${after.createdAt},id.lt.${after.id})`);
    const {data,error} = await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1);
    if (error) throw error;
    const topics = await user.client.from("project_topics").select("id,name").eq("owner_id",user.id).eq("project_id",projectId);
    if (topics.error) throw topics.error;
    const capture = run.captures as unknown as {hint_mode:string; projects:{catalog_version:number}};
    const rows: CaptureProposal[] = data.slice(0,limit).map(row => {
      const topic = topics.data.find(t => t.name.toLowerCase() === row.topic?.toLowerCase());
      return {projectId,captureId:runId,id:row.id,createdAt:utc(row.created_at),kind:"create",
        status:row.accepted_at ? "accepted" : row.rejected_at ? "rejected" : "pending", version:row.accepted_at || row.rejected_at ? 2 : 1,
        catalogVersion:capture.projects.catalog_version,typeLocked:capture.hint_mode==="locked",reason:row.reason,
        evidence:[{source:{kind:"capture",id:runId},recordVersion:null,excerpt:row.source_excerpt}],
        after:{title:row.title,body:row.body,type:row.type,topic: topic ? {kind:"existing",topicId:topic.id} :
          row.topic ? {kind:"candidate",name:row.topic} : {kind:"unassigned"}}};
    });
    return json({data:rows,nextCursor:data.length>limit ? encodeCursor(user.id,rows[limit-1],collection) : null});
  });
}
