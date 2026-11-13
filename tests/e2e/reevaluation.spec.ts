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
