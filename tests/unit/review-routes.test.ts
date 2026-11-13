// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as proposals } from "../../app/api/v2/projects/[projectId]/runs/[runId]/proposals/route";
import { POST as accept } from "../../app/api/v1/captures/[captureId]/accept/route";
import { POST as manual } from "../../app/api/v1/projects/[projectId]/records/route";
import { GET as catalog } from "../../app/api/v2/projects/[projectId]/topics/route";

vi.mock("server-only",()=>({}));
const { identity } = vi.hoisted(()=>({identity:vi.fn()}));
vi.mock("../../src/auth/server",()=>({authenticatedUser:identity}));
const transport = vi.fn<typeof fetch>();
const projectId = crypto.randomUUID(), runId = crypto.randomUUID(), userId = crypto.randomUUID();
const context = {params:Promise.resolve({projectId,runId})};
const url = "http://localhost/api/v2/projects/" + projectId + "/runs/" + runId + "/proposals";

beforeEach(()=>{
  transport.mockReset();
  const client = createClient("http://localhost","fixture",{accessToken:async()=>"fixture",global:{fetch:transport}});
  identity.mockResolvedValue({id:userId,client});
});

it("reads persisted identity, status and source without quota reservation or provider requests",async()=>{
  const id = crypto.randomUUID(), topicId = crypto.randomUUID();
  const now = new Date().toISOString();
  transport.mockResolvedValueOnce(Response.json([{capture_id:runId,captures:{hint_mode:"locked",projects:{catalog_version:4}}}]))
    .mockResolvedValueOnce(Response.json([{id,created_at:now,accepted_at:null,rejected_at:now,type:"idea",topic:"Notes",
      title:"Reviewed",body:"Original",source_excerpt:"Original",reason:"Exact wording."}]))
    .mockResolvedValueOnce(Response.json([{id:topicId,name:"Notes"}]));
  const res = await proposals(new Request(url),context);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({nextCursor:null,data:[{id,captureId:runId,status:"rejected",version:2,
    catalogVersion:4,typeLocked:true,after:{topic:{kind:"existing",topicId}},evidence:[{excerpt:"Original"}]}]});
  const calls = transport.mock.calls.map(([target])=>new URL(String(target)));
  expect(calls.map(call=>call.pathname)).toEqual(["/rest/v1/organizations","/rest/v1/capture_suggestions","/rest/v1/project_topics"]);
  expect(calls.every(call=>call.searchParams.get("owner_id") === "eq."+userId && call.searchParams.get("project_id")==="eq."+projectId)).toBe(true);
});

it("returns the same 404 for an unknown run or another owner's run",async()=>{
  transport.mockResolvedValue(Response.json([]));
  expect((await proposals(new Request(url),context)).status).toBe(404);
  expect(transport).toHaveBeenCalledTimes(1);
});

it("requires same-origin review and manual creation before database access",async()=>{
  const req = () => new Request(url,{method:"POST",headers:{origin:"https://other.test",host:"localhost"}});
  expect((await accept(req(),{params:Promise.resolve({captureId:runId})})).status).toBe(403);
  expect((await manual(req(),context)).status).toBe(403);
  expect(transport).not.toHaveBeenCalled();
});

it("loads approved labels only from the owned project's catalog",async()=>{
  transport.mockResolvedValueOnce(Response.json({version:2,maxActive:4,topics:[{id:runId,name:"Notes",projectId,version:1}]}));
  const res = await catalog(new Request("http://localhost/topics"),context);
  expect(await res.json()).toMatchObject({data:{version:2,maxActive:4,topics:[{id:runId,name:"Notes"}]}});
  expect(new URL(String(transport.mock.calls[0][0])).pathname).toBe("/rest/v1/rpc/topic_catalog");
  expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({p_project:projectId});
});
