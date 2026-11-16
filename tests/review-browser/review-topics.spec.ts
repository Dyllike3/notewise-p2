import { test, expect } from "@playwright/test";
const projectId = "22222222-2222-4222-8222-222222222222", runId = "33333333-3333-4333-8333-333333333333";
const topicId = "44444444-4444-4444-8444-444444444444", proposalId = "55555555-5555-4555-8555-555555555555";
test("edits a grounded saved proposal and requires an explicit approval on desktop and mobile", async ({ page }, info) => {
  const session = await (await page.request.get("http://127.0.0.1:3193/session")).json();
  await page.context().addCookies([{ ...session, url: "http://127.0.0.1:3192", httpOnly: true, sameSite: "Lax" }]);
  const writes: unknown[] = [];
  const run = { id: runId, projectId, mode: "new", includeRecordContext: false, version: 2, createdAt: "2026-11-13T12:00:00Z", generation: "finished", totalTargets: 1, completedTargets: 1, pendingProposals: 1, lastError: null };
  await page.route("**/api/v2/projects/**", async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let body: unknown;
    if (request.method() === "POST") { writes.push(request.postDataJSON()); body = { data: [{ proposalId, status: "accepted", recordId: topicId }] }; }
    else if (path.endsWith("/topics")) body = { data: { version: 1, maxActive: 4, topics: [{ id: topicId, projectId, name: "Architecture", version: 1 }] } };
    else if (path.endsWith("/overview")) body = { data: [], nextCursor: null };
    else if (path.endsWith("/runs")) body = { data: [run], nextCursor: null };
    else if (path.endsWith("/proposals")) body = { data: [{ id: proposalId, projectId, kind: "create", captureId: topicId, typeLocked: false, version: 1, catalogVersion: 1, status: "pending", createdAt: run.createdAt, reason: "A tentative implementation option.", after: { type: "idea", title: "Consider PostgreSQL", body: "Maybe use PostgreSQL.", topic: { kind: "existing", topicId } }, evidence: [{ source: { kind: "capture", id: topicId }, excerpt: "Maybe use PostgreSQL." }] }], nextCursor: null };
    else body = { data: run };
    await route.fulfill({ json: body });
  });
  await page.goto(`/projects/${projectId}/review?run=${runId}`);
  await expect(page.getByRole("textbox", { name: "Reviewed body" })).toHaveValue("Maybe use PostgreSQL.");
  expect(writes).toEqual([]);
  await page.getByRole("textbox", { name: "Reviewed title" }).fill("Evaluate PostgreSQL");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: info.outputPath("review.png"), fullPage: true });
  await page.getByRole("button", { name: "Accept reviewed proposal" }).click();
  await expect(page.getByText("Record saved.", { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ expectedCatalogVersion: 1, items: [{ action: "accept", fields: { title: "Evaluate PostgreSQL", type: "idea", topicId } }] });
});
test("previews a Topic merge without writing and requires confirmation", async ({ page }, info) => {
  const session = await (await page.request.get("http://127.0.0.1:3193/session")).json();
  await page.context().addCookies([{ ...session, url: "http://127.0.0.1:3192", httpOnly: true, sameSite: "Lax" }]);
  const destinationId = "66666666-6666-4666-8666-666666666666";
  let merged = false; const writes: unknown[] = [];
  await page.route("**/api/v2/projects/**", async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === "POST") { writes.push(request.postDataJSON()); merged = true; }
    const topics = [{ id: destinationId, projectId, name: "Research", version: 1 }, ...merged ? [] : [{ id: topicId, projectId, name: "Drafts", version: 1 }]];
    const body = path.endsWith("/legacy-topic-labels") ? { data: [], nextCursor: null } : path.endsWith("/merge-preview") ?
      { data: { sourceId: topicId, destinationId, affectedRecords: 12, expectedCatalogVersion: 1, previewToken: "preview-token" } } :
      { data: { version: merged ? 2 : 1, maxActive: 4, topics } };
    await route.fulfill({ json: body });
  });
  await page.goto(`/projects/${projectId}/topics`);
  await page.getByRole("combobox", { name: "Merge source" }).selectOption(topicId);
  await page.getByRole("combobox", { name: "Merge destination" }).selectOption(destinationId);
  await page.getByRole("button", { name: "Preview merge" }).click();
  await expect(page.getByText(/12 records will be reassigned/)).toBeVisible();
  expect(writes).toEqual([]);
  await expect(page.getByRole("button", { name: "Confirm merge" })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: info.outputPath("topics.png"), fullPage: true });
  await page.getByRole("checkbox", { name: "I confirm this Topic merge" }).check();
  await page.getByRole("button", { name: "Confirm merge" }).click();
  await expect(page.getByText("1 of 4 Topic slots")).toBeVisible();
  expect(writes).toEqual([{ destinationId, expectedCatalogVersion: 1, previewToken: "preview-token", confirm: true }]);
});
test("creates and renames 120-code-point Topics without truncation and rejects 121", async ({ page }) => {
  const session = await (await page.request.get("http://127.0.0.1:3193/session")).json();
  await page.context().addCookies([{ ...session, url: "http://127.0.0.1:3192", httpOnly: true, sameSite: "Lax" }]);
  const writes: { name: string }[] = [];
  await page.route("**/api/v2/projects/**", async route => {
    if (route.request().method() !== "GET") writes.push(route.request().postDataJSON());
    await route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/legacy-topic-labels") ? { data: [], nextCursor: null } :
      { data: { version: 1, maxActive: 4, topics: [{ id: topicId, projectId, name: "Drafts", version: 1 }] } } });
  });
  await page.goto(`/projects/${projectId}/topics`);
  const name = "📚".repeat(120), input = page.getByRole("textbox", { name: "New Topic name", exact: true });
  await input.fill(name); await expect(input).toHaveValue(name);
  await page.getByRole("button", { name: "Approve new Topic" }).click();
  await expect(page.getByRole("textbox", { name: "Rename Drafts" })).toBeEnabled();
  await page.getByRole("textbox", { name: "Rename Drafts" }).fill(name);
  await page.getByRole("button", { name: "Save name for Drafts" }).click();
  await expect(input).toBeEnabled();
  await input.fill(name + "📚"); await page.getByRole("button", { name: "Approve new Topic" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "1–120 Unicode characters" })).toBeVisible();
  expect(writes.map(write => write.name)).toEqual([name, name]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
