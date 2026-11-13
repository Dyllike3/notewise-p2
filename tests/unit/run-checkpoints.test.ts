// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { POST as advance } from "../../app/api/v2/projects/[projectId]/runs/[runId]/advance/route";

vi.mock("server-only",()=>({}));
const {identity}=vi.hoisted(()=>({identity:vi.fn()}));
vi.mock("../../src/auth/server",()=>({authenticatedUser:identity}));
const projectId=crypto.randomUUID(), runId=crypto.randomUUID(), id=crypto.randomUUID();
const context={params:Promise.resolve({projectId,runId})};
const target={id,kind:"record",type:"unsorted",title:"PostgreSQL",body:"Maybe use PostgreSQL.",topic:null,typeLocked:false,
  projectId,createdAt:new Date().toISOString()};
const candidate={type:"idea",title:"PostgreSQL",body:target.body,topic:null,sourceExcerpt:target.body,reason:"Tentative wording."};
const db=vi.fn<typeof fetch>(), provider=vi.fn<typeof fetch>();
const lease=crypto.randomUUID();
let generate=true,quota=true;
let record=true;
let completed:unknown;
function call(){
  return advance(new Request("http://localhost/run/advance",{method:"POST",headers:{host:"localhost",origin:"http://localhost",
    "Idempotency-Key":crypto.randomUUID(),"Content-Type":"application/json"},body:'{"expectedVersion":1}'}),context);
}
beforeEach(()=>{
  generate=true; quota=true; record=true; completed=null;
  db.mockReset();provider.mockReset();
  vi.stubEnv("AI_WRITE_SECRET","test-writer");vi.stubEnv("AI_BASE_URL","http://localhost:12345/v1");
  vi.stubEnv("AI_MODEL","fixture");vi.stubEnv("AI_API_KEY","fixture");
  identity.mockResolvedValue({id:crypto.randomUUID(),client:createClient("http://localhost","fixture",{accessToken:async()=>"fixture",global:{fetch:db}})});
  vi.stubGlobal("fetch",provider);
  db.mockImplementation(async(url,init)=>{
    const name=String(url).split("/").pop();
    expect(new Headers(init?.headers).get("x-notewise-writer")).toBe("test-writer");
    if(name==="claim_run_checkpoint")return Response.json({lease,generate,target:record?target:{...target,kind:"capture",rawText:target.body,hintMode:"auto",typeHint:null},topics:["SQL"],context:[]});
    if(name==="reserve_ai_call")return Response.json(quota);
    if(name==="finish_run_checkpoint"){completed=JSON.parse(String(init?.body));return Response.json({generation:"finished"});}
    throw new Error("Unexpected RPC");
  });
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
function reply(suggestions:unknown){provider.mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify({suggestions})}}]}));}

it("validates a single Record replacement before sending it to the fenced checkpoint",async()=>{
  reply([candidate]);
  expect((await call()).status).toBe(200);
  expect(completed).toMatchObject({p_lease:lease,p_items:[candidate],p_error:null});
  expect(provider).toHaveBeenCalledTimes(1);
});
it("rejects an output that tries to redirect a proposal to a context Record",async()=>{
  reply([{...candidate,recordId:crypto.randomUUID()}]);
  expect((await call()).status).toBe(502);
  expect(completed).toMatchObject({p_items:null,p_error:"invalidAiOutput"});
});
it("keeps the failed checkpoint recoverable on a provider outage",async()=>{
  record=false;provider.mockResolvedValue(new Response(null,{status:503}));
  expect((await call()).status).toBe(503);
  expect(completed).toMatchObject({p_items:null,p_error:"aiUnavailable"});
});
it("records a rate-limited failure without a provider request",async()=>{
  quota=false;
  const response=await call();
  expect(response.status).toBe(429);expect(response.headers.get("Retry-After")).toBeTruthy();
  expect(provider).not.toHaveBeenCalled();
  expect(completed).toMatchObject({p_error:"rateLimited"});
});
it("checkpoints a canonical result without provider configuration or quota reservation",async()=>{
  generate=false;vi.stubEnv("AI_API_KEY","");
  expect((await call()).status).toBe(200);
  expect(db.mock.calls.map(([url])=>String(url).split("/").pop())).toEqual(["claim_run_checkpoint","finish_run_checkpoint"]);
  expect(provider).not.toHaveBeenCalled();
});
