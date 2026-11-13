import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("all seven Topic operations require a verified session",async({request})=>{
  const project="/api/v2/projects/"+randomUUID(),source=project+"/topics/"+randomUUID();
  for (const [method,url] of [
    ["GET",project+"/topics"],["POST",project+"/topics"],["PATCH",source],
    ["GET",source+"/merge-preview?destinationId="+randomUUID()],["POST",source+"/merge"],
    ["GET",project+"/legacy-topic-labels"],["POST",project+"/legacy-topic-labels/map"],
  ]) {
    const response=await request.fetch(url,{method});
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({error:{code:"unauthenticated"}});
  }
});
