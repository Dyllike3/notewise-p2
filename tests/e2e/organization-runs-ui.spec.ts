import { randomUUID } from "node:crypto";
import { test, expect } from "../fixtures/authenticated";

test("restores a failed second target and explicitly resumes against disposable Supabase", async ({ page, baseURL }) => {
  const headers = { origin: baseURL! };
  const projectResponse = await page.request.post("/api/v1/projects", { headers, data: { name: "Run UI recovery" } });
  expect(projectResponse.status()).toBe(201);
  const project = (await projectResponse.json()).data;
  const projectPath = "/api/v1/projects/" + project.id;
  const texts = ["Maybe use PostgreSQL.", "Recoverable outage fixture " + randomUUID()];
  for (const rawText of texts) {
    const saved = await page.request.post(projectPath + "/captures", {
      headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { rawText },
    });
    expect(saved.status()).toBe(201);
  }
  const contextResponse = await page.request.post(projectPath + "/records", { headers,
    data: { type: "reference", title: "Context-only reference", body: "PostgreSQL supports transactions.", topic: null } });
  expect(contextResponse.status()).toBe(201);
  const context = (await contextResponse.json()).data;
  let advances = 0;
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/advance")) advances++;
  });
  await page.goto(`/projects/${project.id}/organize`);
  await page.getByRole("radio", { name: "Selected", exact: true }).check();
  for (const text of texts) await page.getByRole("checkbox", { name: text, exact: true }).check();
  await page.getByRole("button", { name: "Organize Selected" }).click();
  const progress = page.getByRole("region", { name: "Organization progress" });
  await expect(progress).toContainText("0 of 2 targets completed");
  expect(advances).toBe(0);
  await expect(page.getByRole("region", { name: "Frozen targets" }).getByText(context.title, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Process next target" }).click();
  await expect(progress).toContainText("1 of 2 targets completed");
  await page.getByRole("button", { name: "Process next target" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  expect(advances).toBe(2);
  await page.reload();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(progress).toContainText("1 of 2 targets completed");
  await expect(page.getByText("PostgreSQL", { exact: true })).toBeVisible();
  expect(advances).toBe(2);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(progress).toContainText("Generation finished.");
  await expect(progress).toContainText("2 of 2 targets completed");
  expect(advances).toBe(3);
  const records = (await (await page.request.get(projectPath + "/records")).json()).data;
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ id: context.id, version: context.version, body: context.body });
});
