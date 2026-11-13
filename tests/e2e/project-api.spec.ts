import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse } from "@playwright/test";
import { createLocalTestUser, signIn } from "../fixtures/authenticated";

const api = "/api/v1/projects";

async function expectError(response: APIResponse, status: number, code: string) {
  expect(response.status()).toBe(status);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toMatchObject({ error: { code, message: expect.any(String) } });
}

test("all project operations reject guests with JSON 401", async ({ request }) => {
  const path = api + "/" + randomUUID();
  for (const [method, endpoint] of [["GET", api], ["POST", api], ["PATCH", path], ["DELETE", path]]) {
    await expectError(await request.fetch(endpoint, { method }), 401, "unauthenticated");
  }
});

test("project CRUD validates, paginates, isolates owners and requires confirmed deletion", async ({ page, browser, baseURL }) => {
  const alice = await createLocalTestUser(page.request);
  await page.goto("/login");
  await signIn(page, alice);
  const http = page.request;
  const headers = { origin: baseURL! };
  for (const data of [{ name: " " }, { name: "x".repeat(121) }, { name: "x", ownerId: randomUUID() }, { name: "x", description: "" }]) {
    await expectError(await http.post(api, { headers, data }), 400, "validationError");
  }
  await expectError(await http.post(api, { headers: { origin: "https://foreign.example" }, data: { name: "Bad" } }), 403, "forbiddenOrigin");
  const first = await http.post(api, { headers, data: { name: "  First  ", description: "  Detail  " } });
  expect(first.status()).toBe(201);
  const { data: project } = await first.json();
  expect(project).toEqual({ id: expect.any(String), createdAt: expect.stringMatching(/Z$/),
    updatedAt: expect.stringMatching(/Z$/), name: "First", description: "Detail" });
  const path = api + "/" + project.id;
  expect((await http.post(api, { headers, data: { name: "Second" } })).status()).toBe(201);
  const list = await (await http.get(api + "?limit=1")).json();
  expect(list.data.map((p: {name: string}) => p.name)).toEqual(["Second"]);
  const next = api + "?limit=1&cursor=" + encodeURIComponent(list.nextCursor);
  expect(await (await http.get(next)).json()).toEqual({ data: [project], nextCursor: null });
  for (const query of ["limit=0", "limit=1&limit=2", "ownerId=x", "cursor=bad"]) {
    await expectError(await http.get(api + "?" + query), 400, "validationError");
  }
  await expectError(await http.patch(path, { headers, data: {} }), 400, "validationError");
  const patch = await http.patch(path, { headers, data: { description: null } });
  expect(patch.status()).toBe(200);
  expect((await patch.json()).data).toMatchObject({ name: "First", description: null });
  const bob = await browser.newContext({ baseURL });
  try {
    const other = await bob.newPage();
    const account = await createLocalTestUser(other.request);
    await other.goto("/login");
    await signIn(other, account);
    expect(await (await bob.request.get(api)).json()).toEqual({ data: [], nextCursor: null });
    await expectError(await bob.request.get(next), 400, "validationError");
    await expectError(await bob.request.patch(path, { headers, data: { name: "Stolen" } }), 404, "notFound");
    await expectError(await bob.request.delete(path + "?confirm=true", { headers }), 404, "notFound");
  } finally { await bob.close(); }
  await expectError(await http.delete(path, { headers }), 400, "validationError");
  const deletion = await http.delete(path + "?confirm=true", { headers });
  expect(deletion.status()).toBe(200);
  expect(await deletion.json()).toEqual({ data: { id: project.id } });
  await expectError(await http.delete(path + "?confirm=true", { headers }), 404, "notFound");
});

test("a dashboard project survives opening another tab and signing into a fresh browser session", async ({ page, browser, baseURL }) => {
  const account = await createLocalTestUser(page.request);
  await page.goto("/login");
  await signIn(page, account);
  await page.getByLabel("Project name", { exact: true }).fill("Durable project");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("link", { name: "Durable project" })).toBeVisible();
  const tab = await page.context().newPage();
  await tab.goto("/projects");
  await expect(tab.getByRole("link", { name: "Durable project" })).toBeVisible();
  await tab.close();
  const fresh = await browser.newContext({ baseURL });
  try {
    const again = await fresh.newPage();
    await again.goto("/login");
    await signIn(again, account);
    await expect(again.getByRole("link", { name: "Durable project" })).toBeVisible();
  } finally { await fresh.close(); }
});
