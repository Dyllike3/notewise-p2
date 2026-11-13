// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { POST as create } from "../../app/api/v2/projects/[projectId]/topics/route";
import { POST as merge } from "../../app/api/v2/projects/[projectId]/topics/[topicId]/merge/route";
import { GET as preview } from "../../app/api/v2/projects/[projectId]/topics/[topicId]/merge-preview/route";
import { GET as labels } from "../../app/api/v2/projects/[projectId]/legacy-topic-labels/route";

vi.mock("server-only",()=>({}));
const { identity } = vi.hoisted(()=>({ identity: vi.fn() }));
vi.mock("../../src/auth/server",()=>({ authenticatedUser:identity }));

const projectId=randomUUID(), topicId=randomUUID(), destinationId=randomUUID(), owner=randomUUID();
const context={params:Promise.resolve({projectId,topicId})};
const collection={params:Promise.resolve({projectId})};
const rpc=vi.fn();
const key=randomUUID();
const url="http://localhost/api/v2/projects/"+projectId+"/topics";
function write(data:unknown,origin="http://localhost") {
  return new Request(url,{method:"POST",headers:{origin,host:"localhost","content-type":"application/json","Idempotency-Key":key},body:JSON.stringify(data)});
}
beforeEach(()=>{
  rpc.mockReset();
  identity.mockResolvedValue({id:owner,client:{rpc}});
});

it("passes the normalized approval and receipt to PostgreSQL",async()=>{
  const catalog={version:2,maxActive:4,topics:[{id:topicId,name:"Design",projectId,version:1}]};
  rpc.mockResolvedValue({data:catalog,error:null});
  const response=await create(write({name:" Design ",expectedCatalogVersion:1}),collection);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({data:catalog});
  expect(rpc).toHaveBeenCalledWith("mutate_topic",{p_project:projectId,p_operation:"create",p_source:null,p_key:key,p_body:{name:"Design",expectedCatalogVersion:1}});
});

it("rejects cross-origin approval, owner injection and an unconfirmed merge before DB writes",async()=>{
  expect((await create(write({name:"A",expectedCatalogVersion:1},"https://foreign.test"),collection)).status).toBe(403);
  expect((await create(write({name:"A",ownerId:owner,expectedCatalogVersion:1}),collection)).status).toBe(400);
  expect((await merge(write({destinationId,confirm:false,previewToken:"old",expectedCatalogVersion:1}),context)).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it.each(["staleVersion","topicLimit","topicNameConflict","idempotencyConflict"])("returns stable 409 code %s",async code=>{
  rpc.mockResolvedValue({error:{code:"PT409",message:code}});
  const response=await create(write({name:"A",expectedCatalogVersion:1}),collection);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({error:{code}});
});

it("obtains the preview from the authenticated provider using only the selected pair",async()=>{
  rpc.mockResolvedValue({data:{sourceId:topicId,destinationId,affectedRecords:2,previewToken:"token",expectedCatalogVersion:3}});
  const response=await preview(new Request(url+"?destinationId="+destinationId),context);
  expect(await response.json()).toMatchObject({data:{affectedRecords:2}});
  expect(rpc).toHaveBeenCalledWith("topic_merge_preview",{p_project:projectId,p_source:topicId,p_destination:destinationId});
});

it("paginates exact legacy labels and rejects cursor reuse under a different Project",async()=>{
  const a={label:"A",recordCount:2},b={label:"a",recordCount:1};
  rpc.mockResolvedValueOnce({data:[a,b]}).mockResolvedValueOnce({data:[b]});
  const page=await (await labels(new Request(url+"?limit=1"),collection)).json();
  expect(page.data).toEqual([a]);
  const next=new Request(url+"?limit=1&cursor="+page.nextCursor);
  expect(await (await labels(next,collection)).json()).toEqual({data:[b],nextCursor:null});
  expect(rpc).toHaveBeenLastCalledWith("legacy_topic_labels",{p_project:projectId,p_after:"A",p_limit:2});
  expect((await labels(next,{params:Promise.resolve({projectId:randomUUID()})})).status).toBe(400);
});
