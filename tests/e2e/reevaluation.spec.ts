import {randomUUID} from "node:crypto";
import {expect, test} from "@playwright/test";
import {test as authenticated} from "../fixtures/authenticated";

test("manual re-evaluation denies guests", async ({request}) => {
  const response = await request.post("/api/v2/projects/"+randomUUID()+"/records/"+randomUUID()+"/re-evaluate",{data:{expectedVersion:1}});
  expect(response.status()).toBe(401);
  expect((await response.json()).error.code).toBe("unauthenticated");
});

authenticated("reopens a saved no-change re-evaluation with the original receipt", async ({page,baseURL}) => {
  const headers = {origin:baseURL!};
  const project = (await (await page.request.post("/api/v1/projects",{headers,data:{name:"Re-evaluation"}})).json()).data;
  const record = (await (await page.request.post("/api/v1/projects/"+project.id+"/records",{headers,
    data:{type:"unsorted",topic:null,title:"Fragment",body:"Fragment."}})).json()).data;
  const base = "/api/v2/projects/"+project.id;
  const url = base+"/records/"+record.id+"/re-evaluate";
  const options = {headers:{...headers,"Idempotency-Key":randomUUID()},data:{expectedVersion:1}};
  const response = await page.request.post(url,options);
  expect(response.status()).toBe(200);
  const {data} = await response.json();
  expect(data).toEqual({recordId:record.id,baseVersion:1,runId:expect.any(String),proposalId:null});
  expect(await (await page.request.post(url,options)).json()).toEqual({data});
  expect((await (await page.request.get(base+"/runs/"+data.runId)).json()).data.generation).toBe("finished");
  expect((await (await page.request.get(base+"/runs/"+data.runId+"/proposals")).json()).data).toEqual([]);
});

authenticated("applies a context-supported Topic only through explicit run review", async ({page,baseURL}) => {
  const request=page.request;
  const headers={origin:baseURL!};
  const project=(await (await request.post("/api/v1/projects",{headers,data:{name:"Clock research"}})).json()).data;
  const base="/api/v2/projects/"+project.id, records="/api/v1/projects/"+project.id+"/records";
  const topicResponse=await request.post(base+"/topics",{headers:{...headers,"Idempotency-Key":randomUUID()},
    data:{name:"Distributed systems",expectedCatalogVersion:1}});
  expect(topicResponse.status()).toBe(201);
  const catalog=(await topicResponse.json()).data;
  const target=(await (await request.post(records,{headers,data:{
    type:"reference",title:"Clocks",body:"Vector clocks track events.",topic:null,
  }})).json()).data;
  const context=(await (await request.post(records,{headers,data:{
    type:"reference",title:"Ordering",body:"Vector clocks order events.",topic:"Distributed systems",
  }})).json()).data;
  const response=await request.post(base+"/records/"+target.id+"/re-evaluate",{
    headers:{...headers,"Idempotency-Key":randomUUID()},data:{expectedVersion:1},
  });
  expect(response.status()).toBe(200);
  const {runId,proposalId}=(await response.json()).data;
  const run=base+"/runs/"+runId;
  const proposal=(await (await request.get(run+"/proposals")).json()).data[0];
  expect(proposal).toMatchObject({id:proposalId,recordId:target.id,status:"pending",after:{topic:{kind:"existing",topicId:catalog.topics[0].id}},
    evidence:[{source:{id:target.id},recordVersion:1},{source:{id:context.id},recordVersion:1}]});
  expect((await (await request.get(records)).json()).data).toEqual(expect.arrayContaining([expect.objectContaining({id:target.id,version:1,topic:null})]));
  const reviewed=await request.post(run+"/review",{headers:{...headers,"Idempotency-Key":randomUUID()},data:{
    expectedCatalogVersion:catalog.version,items:[{action:"accept",proposalId,expectedVersion:proposal.version,
      fields:{type:target.type,title:target.title,body:target.body,topicId:catalog.topics[0].id}}],
  }});
  expect(reviewed.status()).toBe(200);
  expect((await (await request.get(records)).json()).data).toEqual(expect.arrayContaining([
    expect.objectContaining({id:target.id,version:2,topic:"Distributed systems"}),expect.objectContaining({id:context.id,version:1}),
  ]));
});
