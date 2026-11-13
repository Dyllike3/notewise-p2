import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse } from "@playwright/test";
import { createLocalTestUser, signIn } from "../fixtures/authenticated";

async function error(response: APIResponse, status: number, code: string) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ error: { code } });
}

test("guests cannot read, save or organize captures", async ({ request }) => {
  const id = randomUUID();
  const history = "/api/v1/projects/" + id + "/captures";
  for (const response of [await request.get(history), await request.post(history),
    await request.post("/api/v1/captures/" + id + "/organize"),
    await request.post("/api/v1/captures/" + id + "/accept"), await request.get("/api/v1/projects/" + id + "/records"),
    await request.post("/api/v1/projects/" + id + "/records"), await request.get("/api/v2/projects/" + id + "/runs/" + id + "/proposals"),
    await request.post("/api/v2/projects/" + id + "/runs/" + id + "/review")]) {
    await error(response, 401, "unauthenticated");
  }
});

test("concurrent capture retries and organization converge without accepting records", async ({ page, browser, baseURL }) => {
  const account = await createLocalTestUser(page.request);
  await page.goto("/login");
  await signIn(page, account);
  const http = page.request;
  const headers = { origin: baseURL!, "Idempotency-Key": randomUUID() };
  const project = await http.post("/api/v1/projects", { headers, data: { name: "Concurrent notes" } });
  const { data: { id } } = await project.json();
  const history = "/api/v1/projects/" + id + "/captures";
  const rawText = "  Maybe use PostgreSQL.\r\n  ";
  const save = (data: unknown) => http.post(history, { headers, data });
  await error(await http.post(history, { headers: { origin: baseURL! }, data: { rawText } }), 400, "validationError");
  for (const data of [{ rawText: "\t" }, { rawText: "x".repeat(5001) }, { rawText, hintMode: "locked" },
    { rawText, typeHint: "idea" }, { rawText, ownerId: randomUUID() }]) await error(await save(data), 400, "validationError");

  const writes = await Promise.all([save({ rawText }), save({ rawText, hintMode: "auto", typeHint: null })]);
  for (const write of writes) expect(write.status()).toBe(201);
  const capture = (await writes[0].json()).data;
  expect((await writes[1].json()).data).toEqual(capture);
  expect(capture).toMatchObject({ rawText, hintMode: "auto", typeHint: null, projectId: id });
  await error(await save({ rawText: rawText.trim() }), 409, "idempotencyConflict");
  expect(await (await http.get(history)).json()).toEqual({ data: [capture], nextCursor: null });
  const organize = "/api/v1/captures/" + capture.id + "/organize";
  await error(await http.post(organize, { headers, data: { context: "untrusted" } }), 400, "validationError");
  const results = await Promise.all([http.post(organize, { headers }), http.post(organize, { headers })]);
  for (const result of results) expect(result.status()).toBe(200);
  const proposals = (await results[0].json()).data.suggestions;
  expect(proposals).toHaveLength(1);
  expect(proposals[0]).toMatchObject({ id: expect.any(String), captureId: capture.id, type: "idea", topic: null });
  expect((await results[1].json()).data.suggestions).toEqual(proposals);
  expect((await (await http.post(organize, { headers })).json()).data.suggestions).toEqual(proposals);

  const bob = await browser.newContext({ baseURL });
  try {
    const other = await bob.newPage();
    const credentials = await createLocalTestUser(other.request);
    await other.goto("/login");
    await signIn(other, credentials);
    await error(await other.request.get(history), 404, "notFound");
    await error(await other.request.post(history, { headers, data: { rawText } }), 404, "notFound");
    await error(await other.request.post(organize, { headers }), 404, "notFound");
    await error(await other.request.get("/api/v2/projects/" + id + "/runs/" + capture.id + "/proposals"),404,"notFound");
    await error(await other.request.get("/api/v1/projects/" + id + "/records"),404,"notFound");
    await error(await other.request.post("/api/v1/captures/" + capture.id + "/accept", {headers,data:{items:[]}}),404,"notFound");
  } finally { await bob.close(); }

  await page.goto("/projects/" + id);
  await page.getByRole("tab", { name: "Capture History" }).click();
  await page.getByRole("button", { name: "Organize capture" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Proposals for review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "PostgreSQL" })).toBeVisible();
  const accept = "/api/v1/captures/" + capture.id + "/accept";
  const approval = { items: [{ suggestionId: proposals[0].id, type: "reference", topic: null, title: "Reviewed PostgreSQL", body: "User edit" }] };
  const approve = () => http.post(accept, { headers, data: approval });
  const pair = await Promise.all([approve(), approve()]);
  for (const response of pair) expect(response.status()).toBe(201);
  const approved = (await pair[0].json()).data;
  expect((await pair[1].json()).data).toEqual(approved);
  expect(approved).toMatchObject([{ captureId: capture.id, title: "Reviewed PostgreSQL", sourceExcerpt: proposals[0].sourceExcerpt }]);
  await error(await http.post(accept, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: approval }), 409, "alreadyAccepted");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Reviewed PostgreSQL" })).toBeVisible();
  const reopened = await browser.newContext({baseURL});
  try {
    const sameOwner = await reopened.newPage();
    await sameOwner.goto("/login");
    await signIn(sameOwner,account);
    await sameOwner.goto("/projects/" + id);
    await expect(sameOwner.getByRole("heading",{name:"Reviewed PostgreSQL"})).toBeVisible();
    const generationRequests: string[] = [];
    sameOwner.on("request",request=>{ if (request.url().endsWith("/organize")) generationRequests.push(request.url()); });
    await sameOwner.getByRole("tab",{name:"Capture History"}).click();
    await sameOwner.getByRole("button",{name:"Open saved review"}).click();
    await expect(sameOwner.getByText("Proposal accepted.",{exact:true})).toBeVisible();
    expect(generationRequests).toEqual([]);
  } finally { await reopened.close(); }
  const another = await http.post(history, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { rawText: "Provider outage fixture" } });
  expect(another.status()).toBe(201);
  const failed = (await another.json()).data;
  await error(await http.post("/api/v1/captures/" + failed.id + "/organize", { headers }), 503, "aiUnavailable");
  const first = await (await http.get(history + "?limit=1")).json();
  expect(first.data).toEqual([failed]);
  const next = "?cursor=" + encodeURIComponent(first.nextCursor);
  expect((await (await http.get(history + next)).json()).data).toEqual([capture]);
  const otherProject = await (await http.post("/api/v1/projects", { headers, data: { name: "Other" } })).json();
  await error(await http.get("/api/v1/projects/" + otherProject.data.id + "/captures" + next), 400, "validationError");
});
