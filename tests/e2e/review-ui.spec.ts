import { randomUUID } from "node:crypto";
import { expect, test } from "../fixtures/authenticated";

test("reviews edited proposals, persists a rejection and recovers a manual Record from its Capture", async ({page,baseURL})=>{
  const headers = {origin:baseURL!};
  const project = await page.request.post("/api/v1/projects",{headers,data:{name:"Review notes"}});
  expect(project.status()).toBe(201);
  const {data:{id}} = await project.json();
  const history = "/api/v1/projects/" + id + "/captures";
  for (const rawText of ["Maybe use PostgreSQL.","Maybe use PostgreSQL. A second note."]) {
    const save = await page.request.post(history,{headers:{...headers,"Idempotency-Key":randomUUID()},data:{rawText}});
    expect(save.status()).toBe(201);
  }
  await page.goto("/projects/" + id);
  const historyTab = page.getByRole("tab",{name:"Capture History"});
  await historyTab.click();
  const entry = (text:string)=>page.locator("ol > li").filter({has:page.locator("p.raw-text").filter({hasText:text})});
  const first = page.locator("ol > li").filter({has:page.getByText("Maybe use PostgreSQL.",{exact:true})});
  await first.getByRole("button",{name:"Organize capture"}).click();
  await first.getByLabel("Record title").fill("Reviewed idea");
  await first.getByRole("button",{name:"Accept proposal"}).click();
  await expect(first.getByText("Record saved.",{exact:true})).toBeVisible();
  const second = entry("A second note.");
  await second.getByRole("button",{name:"Organize capture"}).click();
  await second.getByRole("button",{name:"Reject proposal"}).click();
  await expect(second.getByText("Proposal rejected.",{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Reviewed idea"})).toBeVisible();
  await historyTab.click();
  await second.getByRole("button",{name:"Open saved review"}).click();
  await expect(second.getByText("Proposal rejected.",{exact:true})).toBeVisible();
  await second.getByRole("button",{name:"Create record from capture"}).click();
  await second.getByLabel("Record title").fill("Manual recovery");
  await second.getByRole("button",{name:"Save manual record"}).click();
  await expect(second.getByText("Record saved.",{exact:true})).toBeVisible();
  const rows = await page.request.get("/api/v1/projects/" + id + "/records");
  expect(rows.status()).toBe(200);
  const {data} = await rows.json();
  expect(data).toHaveLength(2);
  expect(data).toContainEqual(expect.objectContaining({title:"Manual recovery",captureId:expect.any(String),
    sourceExcerpt:"Maybe use PostgreSQL. A second note."}));
});
