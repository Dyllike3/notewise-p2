import { randomUUID } from "node:crypto";
import { test, expect } from "../fixtures/authenticated";

test("reviews a saved proposal explicitly and keeps the immutable Capture", async ({ page, baseURL }) => {
  const headers = { origin: baseURL!, "Idempotency-Key": randomUUID() };
  const created = await page.request.post("/api/v1/projects", { headers, data: { name: "Persistent review" } });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()).data;
  const original = "Maybe use PostgreSQL.";
  const captured = await page.request.post(`/api/v1/projects/${id}/captures`, { headers, data: { rawText: original } });
  expect(captured.status()).toBe(201);
  const runs = `/api/v2/projects/${id}/runs`;
  const started = await page.request.post(runs, { headers, data: { scope: { mode: "new" }, includeRecordContext: false } });
  expect(started.status()).toBe(201);
  const run = (await started.json()).data;
  const advanced = await page.request.post(`${runs}/${run.id}/advance`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { expectedVersion: run.version } });
  expect(advanced.status()).toBe(200);
  await page.goto(`/projects/${id}/review?run=${run.id}`);
  await page.getByRole("textbox", { name: "Reviewed title" }).fill("Consider PostgreSQL");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Reviewed body" })).toHaveValue(original);
  expect((await (await page.request.get(`/api/v1/projects/${id}/records`)).json()).data).toHaveLength(0);
  await page.getByRole("textbox", { name: "Reviewed title" }).fill("Consider PostgreSQL");
  await page.getByRole("button", { name: "Accept reviewed proposal" }).click();
  await expect(page.getByText("Record saved.", { exact: true })).toBeVisible();
  const records = (await (await page.request.get(`/api/v1/projects/${id}/records`)).json()).data;
  expect(records).toHaveLength(1); expect(records[0]).toMatchObject({ title: "Consider PostgreSQL", type: "idea" });
  const captures = (await (await page.request.get(`/api/v1/projects/${id}/captures`)).json()).data;
  expect(captures[0].rawText).toBe(original);
});

test("creates, renames and explicitly previews and confirms a Topic merge", async ({ page, baseURL }) => {
  const response = await page.request.post("/api/v1/projects", { headers: { origin: baseURL! }, data: { name: "Topic controls" } });
  expect(response.status()).toBe(201);
  const { id } = (await response.json()).data;
  await page.goto(`/projects/${id}/topics`);
  for (const name of ["Drafts", "Research"]) {
    await page.getByRole("textbox", { name: "New Topic name", exact: true }).fill(name);
    await page.getByRole("button", { name: "Approve new Topic" }).click();
    await expect(page.getByRole("textbox", { name: `Rename ${name}` })).toBeEnabled();
  }
  await page.getByRole("textbox", { name: "Rename Drafts" }).fill("Design");
  await page.getByRole("button", { name: "Save name for Drafts" }).click();
  await expect(page.getByRole("textbox", { name: "Rename Design" })).toBeEnabled();
  const catalog = (await (await page.request.get(`/api/v2/projects/${id}/topics`)).json()).data;
  await page.getByRole("combobox", { name: "Merge source" }).selectOption(catalog.topics.find((topic: { name: string }) => topic.name === "Design").id);
  await page.getByRole("combobox", { name: "Merge destination" }).selectOption(catalog.topics.find((topic: { name: string }) => topic.name === "Research").id);
  await page.getByRole("button", { name: "Preview merge" }).click();
  await expect(page.getByText(/0 records will be reassigned/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm merge" })).toBeDisabled();
  await page.getByRole("checkbox", { name: "I confirm this Topic merge" }).check();
  await page.getByRole("button", { name: "Confirm merge" }).click();
  await expect(page.getByText("1 of 4 Topic slots")).toBeVisible();
  expect((await (await page.request.get(`/api/v2/projects/${id}/topics`)).json()).data.topics).toMatchObject([{ name: "Research" }]);
});
