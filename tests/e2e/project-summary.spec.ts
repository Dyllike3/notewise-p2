import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { test as authenticated } from "../fixtures/authenticated";

test("Overview, saved Summary and refresh protect private Project evidence",async({request})=>{
  const path="/api/v2/projects/"+randomUUID();
  for(const res of [await request.get(path+"/overview?groupBy=topic"),await request.get(path+"/summary"),
    await request.post(path+"/summary/refresh")]){
    expect(res.status()).toBe(401);
    expect(await res.json()).toMatchObject({error:{code:"unauthenticated"}});
  }
});

authenticated("groups the same accepted Records and reopens an explicit cited Summary",async({page,baseURL})=>{
  const headers={origin:baseURL!};
  const project=(await (await page.request.post("/api/v1/projects",{headers,data:{name:"Synthesis"}})).json()).data;
  const path="/api/v2/projects/"+project.id;
  expect(await (await page.request.get(path+"/summary")).json()).toEqual({data:null});
  for(const [type,body] of [["idea","Maybe use PostgreSQL."],["question","Will PostgreSQL fit?"]]){
    const res=await page.request.post("/api/v1/projects/"+project.id+"/records",{headers,data:{type,title:"PostgreSQL",body,topic:null}});
    expect(res.status()).toBe(201);
  }
  const before=await (await page.request.get(path+"/overview?groupBy=type")).json();
  expect(before.data).toHaveLength(2);
  expect(await (await page.request.get(path+"/overview?groupBy=other")).status()).toBe(400);
  const one=await (await page.request.get(path+"/overview?groupBy=type&limit=1")).json();
  expect((await page.request.get(path+"/overview?groupBy=topic&cursor="+one.nextCursor)).status()).toBe(400);
  const refresh=await page.request.post(path+"/summary/refresh",{headers:{...headers,"Idempotency-Key":randomUUID()}});
  expect(refresh.status()).toBe(200);
  const saved=await refresh.json();
  expect(saved.data.coverage).toEqual({eligible:2,considered:2});
  expect(saved.data.claims[0].evidence).toHaveLength(2);
  expect(await (await page.request.get(path+"/summary")).json()).toEqual(saved);
  expect(await (await page.request.get(path+"/overview?groupBy=topic")).json()).toEqual(before);
});
