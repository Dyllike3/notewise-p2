import { expect, test } from "../fixtures/authenticated";

test("opens the Projects Dashboard and fits the viewport", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/projects$/);

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Projects Dashboard" })).toBeVisible();
  await expect(main.getByText("No projects yet.", { exact: true })).toBeVisible();

  const overflows = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth;
  });
  expect(overflows).toBe(false);
});
