import "server-only";
import { providerConfig } from "../ai/provider";
import { propose, type Inputs, type Patch } from "../ai/reevaluation";
import { invalid, json, ProjectError, projectRequest, type Identity } from "../projects/http";
import { body, identifier, reviewError } from "./http";
import type { ReevaluateResult } from "../types/api";

async function rpc(user: Identity, name: string, args: Record<string,unknown>, writer?: string) {
  const query=user.client.rpc(name,args);
  if (writer) query.setHeader("x-notewise-writer",writer);
  const {data,error}=await query;
  if (!error) return data;
  if (error.code==="PT409" && error.message==="ineligibleRecord")
    throw new ProjectError(409,"ineligibleRecord","This Record already has a resolved Type and Topic.");
  if (error.code==="PT409" && error.message==="operationInProgress")
    throw new ProjectError(409,"operationInProgress","Re-evaluation is in progress.");
  if (error.code==="PT502") throw new ProjectError(502,"invalidAiOutput","The proposed change could not be verified.");
  reviewError(error);
}

async function version(request: Request) {
  const {expectedVersion}=await body(request,["expectedVersion"]);
  if (!Number.isInteger(expectedVersion) || expectedVersion<1 || expectedVersion>2147483647) invalid("Invalid Record version.");
  return expectedVersion as number;
}
async function generate(user: Identity,input: Inputs,legacy: boolean) {
  const {target}=input;
  if ((target.typeLocked || target.type!=="unsorted") && (legacy ? target.topic!==null : target.topicId!==null || !input.topics.length)) return null;
  try {
    const config=providerConfig();
    if (!await rpc(user,"reserve_ai_call",{},config.writer)) throw new ProjectError(429,"rateLimited","Re-evaluation limit reached.");
    return await propose(config,input,legacy);
  } catch (cause) {
    if (cause instanceof ProjectError && cause.code==="rateLimited") throw new ProjectError(429,"rateLimited","Re-evaluation limit reached.");
    if (cause instanceof ProjectError && cause.code==="invalidAiOutput") throw new ProjectError(502,"invalidAiOutput","Re-evaluation returned unsupported evidence.");
    throw new ProjectError(503,"aiUnavailable","Re-evaluation is unavailable. Try again later.");
  }
}

type Context = {params:Promise<{projectId:string;recordId:string}>};
export function reevaluate(request: Request,context: Context) {
  return projectRequest(request,async user=>{
    const params=await context.params;
    const project=identifier(params.projectId), record=identifier(params.recordId);
    const expected=await version(request), key=identifier(request.headers.get("Idempotency-Key"));
    const writer=process.env.AI_WRITE_SECRET;
    if (!writer) throw new ProjectError(503,"aiUnavailable","Re-evaluation is unavailable.");
    const claim: (Inputs & {runId:string;lease:string}) | {result:ReevaluateResult} =
      await rpc(user,"claim_reevaluation",{p_project:project,p_record:record,p_expected:expected,p_key:key},writer);
    if ("result" in claim) return json({data:claim.result});
    const finish=(patch:Patch|null,error:string|null)=>rpc(user,"finish_reevaluation",{
      p_project:project,p_run:claim.runId,p_lease:claim.lease,p_patch:patch,p_error:error,
    },writer);
    try {
      return json({data:await finish(await generate(user,claim,false),null)});
    } catch (cause) {
      const code=cause instanceof ProjectError ? cause.code : "aiUnavailable";
      await finish(null,code==="rateLimited" || code==="invalidAiOutput" ? code : "aiUnavailable");
      throw cause;
    }
  });
}

export function reevaluateV1(request: Request,context: {params:Promise<{recordId:string}>}) {
  return projectRequest(request,async user=>{
    const record=identifier((await context.params).recordId),expected=await version(request);
    const read=():Promise<Inputs>=>rpc(user,"read_v1_reevaluation",{p_record:record,p_expected:expected});
    const inputs=await read();
    const patch=await generate(user,inputs,true);
    const current=await read();
    if (patch && patch.evidence.some(e=>![current.target,...current.context].some(s=>s.id===e.source.id && s.version===e.recordVersion)))
      throw new ProjectError(409,"staleVersion","The supporting evidence changed.");
    const suggestion=patch && {...(patch.type && {type:patch.type}),...(patch.topic && {topic:patch.topic}),
      reason:patch.reason,sourceRecordIds:patch.evidence.map(e=>e.source.id)};
    return json({data:{recordId:record,baseVersion:expected,suggestion}});
  });
}
