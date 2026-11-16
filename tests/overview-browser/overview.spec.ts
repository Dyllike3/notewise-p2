import { expect, test, type Page } from "@playwright/test";
import { captureId, projectId, rawText } from "../fixtures/overview-browser-data.mjs";

async function session(page: Page, other = false) {
  const response = await page.request.get("http://127.0.0.1:3191/session" + (other ? "?other=1" : ""));
  await page.context().addCookies([{ ...await response.json(), url: "http://127.0.0.1:3190", httpOnly: true, sameSite: "Lax" }]);
}

test("groups every paged Record by Type or approved Topic and opens its exact source", async ({ page }, info) => {
  await session(page);
  const writes: string[] = [];
  page.on("request", request => { if (request.url().includes("/api/") && request.method() !== "GET") writes.push(request.url()); });
  await page.goto(`/projects/${projectId}/overview`);
  await expect(page.getByRole("status")).toHaveText("Showing 25 records. More records available.");
  await page.getByRole("button", { name: "Load more records" }).click();
  await expect(page.getByRole("status")).toHaveText("All 27 records loaded.");
  await expect(page.getByRole("region", { name: "Reference", exact: true }).getByRole("listitem")).toHaveCount(27);
  await page.getByRole("button", { name: "Group by Topic" }).press("Enter");
  await expect(page.getByRole("status")).toHaveText("Showing 25 records. More records available.");
  await page.getByRole("button", { name: "Load more records" }).click();
  await expect(page.getByRole("status")).toHaveText("All 27 records loaded.");
  for (const name of ["Architecture", "Research", "Unassigned"]) {
    await expect(page.getByRole("region", { name, exact: true }).getByRole("listitem")).toHaveCount(9);
  }
  await expect(page.getByRole("region", { name: "Historical label", exact: true })).toHaveCount(0);
  const title = page.getByText("Evidence stays connected", { exact: true });
  await title.focus();
  await title.press("Enter");
  await expect(page.getByRole("link", { name: "View original capture" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath("overview.png") });
  await page.getByRole("link", { name: "View original capture" }).click();
  await expect(page.getByRole("heading", { name: "Original capture" })).toBeVisible();
  expect(await page.getByLabel("Original capture text").textContent()).toBe(rawText);
  await expect(page.locator("main script")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("retains the first page when the second fails and retries without duplicates", async ({ page }) => {
  await session(page);
  await page.goto(`/projects/${projectId}/overview`);
  await expect(page.getByRole("status")).toContainText("Showing 25 records");
  await page.route("**/api/v2/projects/*/overview?*cursor=*", route => route.abort("failed"), { times: 1 });
  await page.getByRole("button", { name: "Load more records" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("loaded records are still here");
  await expect(page.getByRole("listitem")).toHaveCount(25);
  await page.getByRole("button", { name: "Retry loading records" }).click();
  await expect(page.getByRole("status")).toHaveText("All 27 records loaded.");
  await expect(page.getByRole("listitem")).toHaveCount(27);
});

test("guards direct links and does not expose a Capture to a different account", async ({ page }) => {
  await page.goto(`/projects/${projectId}/overview`);
  await expect(page).toHaveURL(/\/login$/);
  await session(page, true);
  await page.goto(`/projects/${projectId}/overview`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Project not found");
  await expect(page.getByText("Evidence stays connected", { exact: true })).toHaveCount(0);
  const response = await page.goto(`/projects/${projectId}/captures/${captureId}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByLabel("Original capture text")).toHaveCount(0);
});
