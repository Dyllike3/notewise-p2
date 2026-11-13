import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { test as authenticated } from "../fixtures/authenticated";

test("all Organization Run operations require a verified session",async({request})=>{
  const runs="/api/v2/projects/"+randomUUID()+"/runs", run=runs+"/"+randomUUID();
  for(const [method,url] of [["POST",runs],["GET",runs],["GET",run],["GET",run+"/targets"],["POST",run+"/advance"],["GET",run+"/proposals"],["POST",run+"/review"]]){
    const response=await request.fetch(url,{method});
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({error:{code:"unauthenticated"}});
  }
});

authenticated("freezes captures, resumes a run, and reopens saved evidence without creating Records",async({page,baseURL})=>{
  const headers={origin:baseURL!,"Idempotency-Key":randomUUID()};
  const project=(await (await page.request.post("/api/v1/projects",{headers,data:{name:"Run workspace"}})).json()).data;
  const projectURL="/api/v1/projects/"+project.id;
  const capture=await page.request.post(projectURL+"/captures",{headers,data:{rawText:"Maybe use PostgreSQL."}});
  expect(capture.status()).toBe(201);
  const runs="/api/v2/projects/"+project.id+"/runs";
  const create=await page.request.post(runs,{headers,data:{scope:{mode:"new"},includeRecordContext:false}});
  expect(create.status()).toBe(201);
  const run=(await create.json()).data;
  const detail=runs+"/"+run.id;
  const request={headers:{...headers,"Idempotency-Key":randomUUID()},data:{expectedVersion:run.version}};
  const advance=await page.request.post(detail+"/advance",request);
  expect(advance.status()).toBe(200);
  const finished=await advance.json();
  expect(finished.data).toMatchObject({generation:"finished",completedTargets:1});
  expect(await (await page.request.post(detail+"/advance",request)).json()).toEqual(finished);
  for(let i=0;i<2;i++){
    expect(await (await page.request.get(detail+"/proposals")).json()).toMatchObject({data:[{kind:"create",status:"pending"}]});
  }
  expect(await (await page.request.get(projectURL+"/records")).json()).toMatchObject({data:[]});
});
