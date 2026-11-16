import { expect, test, type Page } from "@playwright/test";
import { captures, contextRecord, projectId } from "../fixtures/runs-browser-data.mjs";

async function session(page: Page) {
  const data = await (await page.request.get("http://127.0.0.1:3193/session")).json();
  await page.context().addCookies([{ ...data.cookie, url: "http://127.0.0.1:3192", httpOnly: true, sameSite: "Lax" }]);
  return () => page.request.get("http://127.0.0.1:3193/stats?owner=" + data.owner).then(response => response.json());
}
const path = `/projects/${projectId}/organize`;

test("retains the first checkpoint through a failed second target and a provider-free reload", async ({ page }, info) => {
  const stats = await session(page);
  await page.goto(path);
  await page.getByRole("radio", { name: "Selected", exact: true }).check();
  for (const capture of captures) await page.getByRole("checkbox", { name: capture.rawText, exact: true }).check();
  await page.getByRole("button", { name: "Organize Selected" }).click();
  const progress = page.getByRole("region", { name: "Organization progress" });
  await expect(progress).toContainText("0 of 2 targets completed");
  expect((await stats()).providerCalls).toBe(0);
  await expect(page.getByRole("region", { name: "Frozen targets" }).getByText(contextRecord.title, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Process next target" }).click();
  await expect(progress).toContainText("1 of 2 targets completed");
  await expect(page.getByText("PostgreSQL", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Process next target" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  expect((await stats()).providerCalls).toBe(2);
  await page.reload();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(progress).toContainText("1 of 2 targets completed");
  expect((await stats()).providerCalls).toBe(2);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(progress).toContainText("Generation finished.");
  await expect(progress).toContainText("2 of 2 targets completed");
  expect((await stats()).providerCalls).toBe(3);
  await page.getByText("PostgreSQL", { exact: true }).press("Enter");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: info.outputPath("organization-runs.png"), fullPage: true });
  await page.getByRole("radio", { name: "New", exact: true }).check();
  await page.getByRole("button", { name: "Organize New" }).click();
  await expect(progress).toContainText("0 of 0 targets completed");
  await expect(progress).toContainText("No proposals for these targets.");
  expect((await stats()).providerCalls).toBe(3);
});

test("confirms All and replays a lost start acknowledgement with the same body and key", async ({ page }) => {
  const stats = await session(page);
  await page.goto(path);
  await page.getByRole("radio", { name: "All", exact: true }).check();
  await expect(page.getByRole("button", { name: "Reorganize All" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /I confirm reorganizing/ }).check();
  const requests: { body: string | null; key: string | undefined }[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/runs")) requests.push({ body: request.postData(), key: request.headers()["idempotency-key"] });
  });
  await page.route("**/api/v2/projects/*/runs", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch(); expect(response.status()).toBe(201); await route.abort("failed");
  }, { times: 1 });
  await page.getByRole("button", { name: "Reorganize All" }).click();
  await page.getByRole("button", { name: "Retry unacknowledged start" }).click();
  await expect(page.getByRole("region", { name: "Organization progress" })).toContainText("0 of 3 targets completed");
  expect(requests).toHaveLength(2); expect(requests[0]).toEqual(requests[1]);
  expect((await stats()).startWrites).toBe(1); expect((await stats()).providerCalls).toBe(0);
  await expect(page.getByRole("checkbox", { name: /I confirm reorganizing/ })).not.toBeChecked();
});

test("honors Retry-After and reads progress without automatically resuming", async ({ page }) => {
  const stats = await session(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Organize New" }).click();
  await expect(page.getByRole("button", { name: "Process next target" })).toBeEnabled();
  await page.route("**/runs/*/advance", route => route.fulfill({ status: 409, headers: { "Retry-After": "1" },
    json: { error: { code: "operationInProgress", message: "A checkpoint is in progress." } } }), { times: 1 });
  await page.getByRole("button", { name: "Process next target" }).click();
  const retry = page.getByRole("button", { name: "Retry unacknowledged step" });
  await expect(retry).toBeDisabled();
  await expect(retry).toBeEnabled();
  expect((await stats()).providerCalls).toBe(0);
  await retry.click();
  await expect(page.getByRole("region", { name: "Organization progress" })).toContainText("1 of 2 targets completed");
  expect((await stats()).providerCalls).toBe(1);
});
