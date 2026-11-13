import "server-only";
import { generate, providerConfig, rateLimited, unavailable } from "../ai/provider";
import { body, collectionKey, identifier, reviewError } from "../records/http";
import { encodeCursor, invalid, json, noBody, pageOptions, ProjectError, projectRequest, queryParams, type Identity } from "../projects/http";
import type { Capture, OverviewRecord, Run, StartRun, Target } from "../types/api";

type Context = {params: Promise<{projectId: string; runId?: string}>};
type Collection = "runs" | "detail" | "proposals" | "targets";
type Claim = {result: Run} | {lease: string; generate: boolean; topics: string[]; context: unknown[];
  target: (Capture & {kind: "capture"}) | (OverviewRecord & {kind: "record"}) | null};

async function rpc(user: Identity, name: string, args: Record<string,unknown>, writer?: string) {
  const query = user.client.rpc(name,args);
  if (writer) query.setHeader("x-notewise-writer",writer);
  const {data,error} = await query;
  if (error) {
    if (error.code === "PT409" && error.message === "operationInProgress") throw new ProjectError(409,"operationInProgress","A checkpoint is in progress.");
    if (error.code === "PT502") throw new ProjectError(502,"invalidAiOutput","Invalid provider result.");
    if (error.code === "PT400") invalid("Invalid run request.");
    reviewError(error);
  }
  return data;
}

export function start(request: Request, context: Context) {
  return projectRequest(request,async user=>{
    const projectId=identifier((await context.params).projectId);
    const input: StartRun=await body(request,["scope","includeRecordContext"]);
    if (input.scope?.mode==="selected" && Array.isArray(input.scope.targets)) {
      for (const ref of input.scope.targets) {
        if (!ref || typeof ref.id!=="string") invalid("A target UUID is required.");
        ref.id=identifier(ref.id);
      }
    }
    const data=await rpc(user,"start_organization_run",{p_project:projectId,p_key:identifier(request.headers.get("Idempotency-Key")),p_input:input});
    return json({data},201);
  });
}

export function read(collection: Collection) {
  return (request: Request, context: Context)=>projectRequest(request,async user=>{
    const {projectId,runId}=await context.params;
    const project=identifier(projectId), run=runId ? identifier(runId) : null;
    await noBody(request);
    const status=new URL(request.url).searchParams.get("status");
    if (status!==null && !["pending","stale","accepted","rejected"].includes(status)) invalid("Invalid proposal status.");
    const binding=collectionKey(collection,[project,run,status]);
    let limit=1, time:string|null=null, id:string|null=null, ordinal=0;
    if (collection==="detail") queryParams(request,[]);
    else if (collection==="targets") {
      const q=queryParams(request,["limit","cursor"]);
      const value=q.get("limit")??"25";
      limit=Number(value);
      if (!/^\d+$/.test(value)||limit<1||limit>100) invalid("Invalid limit.");
      const cursor=q.get("cursor");
      if (cursor!==null) {
        if (!/^[\w-]{1,512}$/.test(cursor)) invalid("Invalid cursor.");
        let tuple;
        try { tuple=JSON.parse(Buffer.from(cursor,"base64url").toString()); } catch { invalid("Invalid cursor."); }
        if (!Array.isArray(tuple)||tuple.length!==3||tuple[0]!==binding||tuple[1]!==user.id||!Number.isSafeInteger(tuple[2])||tuple[2]<1) invalid("Invalid cursor.");
        ordinal=tuple[2];
      }
    } else {
      const page=pageOptions(request,user.id,binding,collection==="proposals"?["status"]:[]);
      limit=page.limit; time=page.after?.createdAt??null; id=page.after?.id??null;
    }
    const result=await rpc(user,"read_organization_runs",{p_project:project,p_run:run,p_collection:collection,p_status:status,
      p_limit:limit+1,p_time:time,p_id:id,p_ordinal:ordinal});
    if (collection==="detail") return json({data:result});
    const rows=result.slice(0,limit), last=rows.at(-1);
    const nextCursor=result.length<=limit ? null : collection==="targets" ?
      Buffer.from(JSON.stringify([binding,user.id,last.ordinal])).toString("base64url") : encodeCursor(user.id,last,binding);
    const data=collection==="targets" ? rows.map((row:Target)=>({ref:row.ref,baseVersion:row.baseVersion,outcome:row.outcome})) : rows;
    return json({data,nextCursor});
  });
}

export function advance(request: Request, context: Context) {
  return projectRequest(request,async user=>{
    const {projectId,runId}=await context.params;
    const ids={p_project:identifier(projectId),p_run:identifier(runId??null)};
    const {expectedVersion}=await body(request,["expectedVersion"]);
    if (!Number.isInteger(expectedVersion)||expectedVersion<1||expectedVersion>2147483647) invalid("Invalid expected version.");
    const writer=process.env.AI_WRITE_SECRET;
    if (!writer) throw unavailable();
    const claim:Claim=await rpc(user,"claim_run_checkpoint",{...ids,p_key:identifier(request.headers.get("Idempotency-Key")),p_expected:expectedVersion},writer);
    if ("result" in claim) return json({data:claim.result});
    const finish=(items:unknown,error:string|null)=>rpc(user,"finish_run_checkpoint",
      {...ids,p_lease:claim.lease,p_items:items,p_error:error},writer);
    try {
      if (!claim.generate || !claim.target) return json({data:await finish(null,null)});
      const config=providerConfig();
      if (!await rpc(user,"reserve_ai_call",{},config.writer)) throw rateLimited();
      const target=claim.target;
      const record=target.kind==="record" ? target : undefined;
      const source:Capture=target.kind==="capture" ? target : {id:target.id,projectId:target.projectId,createdAt:target.createdAt,
        rawText:target.body,...(target.typeLocked ? {hintMode:"locked",typeHint:target.type} : {hintMode:"auto",typeHint:null})};
      const items=await generate(config,source,claim.context,claim.topics,record && {typeLocked:record.typeLocked,type:record.type,title:record.title,topic:record.topic});
      const changed=record ? items.filter(p=>p.type!==record.type||p.body!==record.body||p.title!==record.title||p.topic!==record.topic) : items;
      return json({data:await finish(changed,null)});
    } catch(cause) {
      const error=cause instanceof ProjectError ? cause : unavailable();
      const reason=["invalidAiOutput","rateLimited"].includes(error.code) ? error.code : "aiUnavailable";
      await finish(null,reason);
      throw error;
    }
  });
}
