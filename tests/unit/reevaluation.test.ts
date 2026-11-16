// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {createClient} from "@supabase/supabase-js";
import {POST} from "../../app/api/v2/projects/[projectId]/records/[recordId]/re-evaluate/route";
import {POST as legacy} from "../../app/api/v1/records/[recordId]/re-evaluate/route";
import {validateChange} from "../../src/ai/reevaluation";
import type {OverviewRecord} from "../../src/types/api";
vi.mock("server-only",()=>({}));
const {identity}=vi.hoisted(()=>({identity:vi.fn()}));
vi.mock("../../src/auth/server",()=>({authenticatedUser:identity}));
const projectId=crypto.randomUUID(),recordId=crypto.randomUUID(),topicId=crypto.randomUUID(),key=crypto.randomUUID();
const target:OverviewRecord={id:recordId,projectId,version:1,title:"Vector clocks",body:"Vector clocks track events.",
  type:"reference",topic:null,topicId:null,typeLocked:true,captureId:null,sourceExcerpt:null,taskDone:false,
  createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
const other={...target,id:crypto.randomUUID(),body:"Vector clocks order events.",topic:"Distributed systems",topicId};
const inputs={target,context:[other],topics:[{id:topicId,name:"Distributed systems"}]};
const change={type:null,topic:"Distributed systems",subject:"Vector clocks",citations:[{index:0,excerpt:target.body},{index:1,excerpt:other.body}]};
const result={recordId,baseVersion:1,runId:crypto.randomUUID(),proposalId:crypto.randomUUID()};
const context={params:Promise.resolve({projectId,recordId})};
const db=vi.fn<typeof fetch>(),provider=vi.fn<typeof fetch>();
let replay=false, quota=true;
let published: Record<string,unknown>|undefined;
function request() {
  return new Request("http://localhost/re-evaluate",{method:"POST",headers:{origin:"http://localhost",host:"localhost",
    "Content-Type":"application/json","Idempotency-Key":key},body:'{"expectedVersion":1}'});
}
beforeEach(()=>{
  db.mockReset();provider.mockReset();published=undefined;quota=true;replay=false;
  vi.stubEnv("AI_WRITE_SECRET","fixture");vi.stubEnv("AI_MODEL","fixture");vi.stubEnv("AI_API_KEY","fixture");
  vi.stubEnv("AI_BASE_URL","http://localhost:12345/v1");
  identity.mockResolvedValue({id:crypto.randomUUID(),client:createClient("http://localhost","fixture",{
    accessToken:async()=>"fixture",global:{fetch:db},
  })});
  vi.stubGlobal("fetch",provider);
  provider.mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify({change})}}]}));
  db.mockImplementation(async(url,init)=>{
    switch(String(url).split("/").pop()){
      case "claim_reevaluation": return Response.json(replay?{result}:{...inputs,runId:result.runId,lease:key});
      case "reserve_ai_call": return Response.json(quota);
      case "finish_reevaluation": published=JSON.parse(String(init?.body));return Response.json(result);
      case "read_v1_reevaluation": return Response.json(inputs);
      default: throw new Error("Unexpected RPC");
    }
  });
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("publishes approved Topic identity and exact authorized citations, preserving the locked Type",async()=>{
  expect(await (await POST(request(),context)).json()).toEqual({data:result});
  expect(published).toMatchObject({p_patch:{type:null,topic:topicId,evidence:[{source:{id:recordId},recordVersion:1},{source:{id:other.id},recordVersion:1}]}});
  expect(provider).toHaveBeenCalledTimes(1);
});
it("keeps the v1 unpersisted free-text suggestion envelope",async()=>{
  const response=await legacy(request(),context);
  expect(await response.json()).toEqual({data:{recordId,baseVersion:1,suggestion:{topic:other.topic,reason:expect.any(String),sourceRecordIds:[recordId,other.id]}}});
  expect(published).toBeUndefined();
});
it("replays without quota or provider configuration",async()=>{
  replay=true;vi.stubEnv("AI_API_KEY","");
  expect(await (await POST(request(),context)).json()).toEqual({data:result});
  expect(db).toHaveBeenCalledTimes(1);expect(provider).not.toHaveBeenCalled();
});
it("preserves insufficiency as an explicit empty result",()=>{
  expect(validateChange({change:null},inputs,false)).toBeNull();
});
it.each(["locked","unknown Topic","fabricated excerpt","foreign source"] as const)("rejects %s before publication",kind=>{
  const proposal=structuredClone(change) as Record<string,unknown>;
  if(kind==="locked") proposal.type="task";
  if(kind==="unknown Topic") proposal.topic="Other";
  if(kind==="fabricated excerpt") proposal.citations=[{index:0,excerpt:"Vector clocks are approved."}];
  if(kind==="foreign source") proposal.citations=[change.citations[0],{index:9,excerpt:other.body}];
  expect(()=>validateChange({change:proposal},inputs,false)).toThrow();
});
it.each([429,503,502])("checkpoints a recoverable error (%i) without a patch",async status=>{
  quota=status!==429;
  provider.mockResolvedValue(status===503?new Response(null,{status}):Response.json({choices:[]}));
  const response=await POST(request(),context);
  expect(response.status).toBe(status);
  expect(published).toMatchObject({p_patch:null,p_error:status===429?"rateLimited":status===503?"aiUnavailable":"invalidAiOutput"});
  expect(provider).toHaveBeenCalledTimes(status===429?0:1);
});
it("rejects a Topic connection supported only by a shared article",()=>{
  const a={...target,body:"The rollout is delayed."},b={...other,body:"The cafeteria opens.",topic:"Food"};
  const proposal={...change,topic:"Food",subject:"The",citations:[{index:0,excerpt:a.body},{index:1,excerpt:b.body}]};
  expect(()=>validateChange({change:proposal},{target:a,context:[b],topics:[{id:topicId,name:"Food"}]},false)).toThrow();
});
it("rejects a Decision classification when the target explicitly denies it",()=>{
  const a={...target,type:"unsorted" as const,typeLocked:false,body:"Nobody decided to cancel the rollout."};
  const proposal={type:"decision",topic:null,subject:"rollout",citations:[{index:0,excerpt:a.body}]};
  expect(()=>validateChange({change:proposal},{...inputs,target:a},false)).toThrow();
});
it("does not assign an explicitly excluded Topic",()=>{
  const a={...target,body:"The topic is not Distributed systems."};
  const proposal={...change,subject:"Distributed systems",citations:[{index:0,excerpt:a.body}]};
  expect(()=>validateChange({change:proposal},{...inputs,target:a},false)).toThrow();
});
it("resolves an unlocked Unsorted Type from its own statement",()=>{
  const a={...target,type:"unsorted" as const,typeLocked:false,body:"Maybe use vector clocks."};
  const proposal={type:"idea",topic:null,subject:"vector clocks",citations:[{index:0,excerpt:a.body}]};
  expect(validateChange({change:proposal},{...inputs,target:a},false)).toMatchObject({type:"idea",topic:null});
});
