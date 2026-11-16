import { test, expect } from "../fixtures/authenticated";
test("explicitly generates a cited Summary, opens source evidence and leaves Records unchanged",async({page,baseURL})=>{
 const headers={origin:baseURL!};
 const created=await page.request.post("/api/v1/projects",{headers,data:{name:"Cited Summary UI"}}); expect(created.status()).toBe(201);
 const {id}=(await created.json()).data;
 for(const [type,body] of [["idea","Maybe use PostgreSQL."],["question","Will PostgreSQL fit?"]]){
  const response=await page.request.post(`/api/v1/projects/${id}/records`,{headers,data:{type,body,title:"PostgreSQL",topic:null}}); expect(response.status()).toBe(201);
 }
 const before=(await(await page.request.get(`/api/v2/projects/${id}/overview?groupBy=type`)).json()).data;
 let refreshes=0; page.on("request",request=>{if(request.method()==="POST"&&request.url().endsWith("/summary/refresh"))refreshes++;});
 await page.goto(`/projects/${id}/summary`); await expect(page.getByText("No saved Summary yet.")).toBeVisible(); expect(refreshes).toBe(0);
 await page.getByRole("button",{name:"Refresh Summary"}).click(); await expect(page.getByText(/2 of 2 eligible sources/)).toBeVisible();
 expect(refreshes).toBe(1); await expect(page.getByRole("link",{name:/Record source · version/})).toHaveCount(2);
 await page.getByRole("link",{name:/Record source · version/}).first().click(); await expect(page.getByLabel("Source text")).toContainText("PostgreSQL");
 await page.getByRole("link",{name:"← Back to Summary"}).click(); await expect(page.getByText(/2 of 2 eligible sources/)).toBeVisible(); expect(refreshes).toBe(1);
 expect((await(await page.request.get(`/api/v2/projects/${id}/overview?groupBy=type`)).json()).data).toEqual(before);
});
