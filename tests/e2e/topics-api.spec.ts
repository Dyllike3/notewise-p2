import { randomUUID } from "node:crypto";
import { test, expect } from "../fixtures/authenticated";

test("concurrent approvals for the last Topic slot serialize and preserve the owning catalog",async({page,baseURL})=>{
  const headers={origin:baseURL!};
  const project=await page.request.post("/api/v1/projects",{headers,data:{name:"Topic race"}});
  expect(project.status()).toBe(201);
  const url="/api/v2/projects/"+(await project.json()).data.id+"/topics";
  const create=(name:string,version:number)=>page.request.post(url,{headers:{...headers,"Idempotency-Key":randomUUID()},
    data:{name,expectedCatalogVersion:version}});
  for (const [idx,name] of ["A","B","C"].entries()) expect((await create(name,idx+1)).status()).toBe(201);
  const responses=await Promise.all([create("D",4),create("E",4)]);
  expect(responses.map(r=>r.status()).sort()).toEqual([201,409]);
  const catalog=(await (await page.request.get(url)).json()).data;
  expect(catalog.version).toBe(5);
  expect(catalog.topics).toHaveLength(4);
  const full=await create("F",5);
  expect(await full.json()).toMatchObject({error:{code:"topicLimit"}});
});
