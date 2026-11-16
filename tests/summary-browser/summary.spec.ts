import { test, expect } from "@playwright/test";
const projectId="22222222-2222-4222-8222-222222222222", sourceId="44444444-4444-4444-8444-444444444444";
test("reads cited partial coverage, refreshes explicitly and preserves the previous result on failure", async({page},info)=>{
 const session=await(await page.request.get("http://127.0.0.1:3193/session")).json();
 await page.context().addCookies([{...session,url:"http://127.0.0.1:3194",httpOnly:true,sameSite:"Lax"}]);
 let posts=0;
 const saved={id:sourceId,createdAt:"2026-11-13T12:00:00Z",stale:false,coverage:{considered:2,eligible:9},claims:[{text:"The project is evaluating PostgreSQL.",evidence:[{source:{kind:"record",id:sourceId},recordVersion:3,excerpt:"Maybe use PostgreSQL."}]}]};
 await page.route("**/api/v2/projects/*/summary**",async route=>{
  if(route.request().method()==="POST") {posts++; await route.abort("failed");}
  else await route.fulfill({json:{data:saved}});
 });
 await page.goto(`/projects/${projectId}/summary`);
 await expect(page.getByText("The project is evaluating PostgreSQL.")).toBeVisible();
 await expect(page.getByText(/2 of 9 eligible sources/)).toBeVisible(); expect(posts).toBe(0);
 await expect(page.getByRole("link",{name:"Record source · version 3"})).toHaveAttribute("href",`/projects/${projectId}/summary/sources/record/${sourceId}`);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.screenshot({path:info.outputPath("summary.png"),fullPage:true});
 await page.getByRole("button",{name:"Reload saved Summary"}).click();
 await expect(page.getByRole("button",{name:"Refresh Summary"})).toBeEnabled(); expect(posts).toBe(0);
 await page.getByRole("button",{name:"Refresh Summary"}).click();
 await expect(page.getByRole("button",{name:"Retry unacknowledged refresh"})).toBeVisible();
 await expect(page.getByText("The project is evaluating PostgreSQL.")).toBeVisible(); expect(posts).toBe(1);
});
