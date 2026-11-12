import { expect, test, type Page } from "../fixtures/authenticated";

// Playwright gives each test a fresh browser context. Set up projects through
// the UI so these journeys do not depend on the mock adapter's storage format.
async function createProject(page: Page, name: string) {
  const nameInput = page.getByRole("textbox", { name: "Project name", exact: true });
  await expect(nameInput).toBeVisible();
  await nameInput.fill(name);
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  const link = page.getByRole("link", { name, exact: true });
  await expect(link).toBeVisible();
  return link;
}

async function openWorkspace(page: Page) {
  await page.goto("/projects");
  const link = await createProject(page, "Studio notes");
  await link.click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/i);
}

test("identifies the empty workspace as temporary mock data", async ({ page }) => {
  await page.goto("/projects");
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  await expect(page.getByText(/mock data/i)).toBeVisible();
  await expect(page.getByText(/this (browser )?tab/i)).toBeVisible();
});

test("validates a project name and keeps a created project across refresh", async ({ page }) => {
  await page.goto("/projects");
  const create = page.getByRole("button", { name: "Create project", exact: true });
  await expect(create).toBeVisible();
  await page.getByRole("textbox", { name: "Project name", exact: true }).fill("   ");
  await create.click();
  await expect(page.getByRole("alert").filter({ hasText: /name/i })).toBeVisible();
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();

  await createProject(page, "Architecture");
  await page.reload();
  await expect(page.getByRole("link", { name: "Architecture", exact: true })).toHaveCount(1);
});

test("renames a project and deletes it only after confirmation", async ({ page }) => {
  await page.goto("/projects");
  const oldLink = await createProject(page, "Draft project");
  const workspaceUrl = await oldLink.getAttribute("href");
  expect(workspaceUrl).toBeTruthy();
  await page.getByRole("button", { name: /rename/i }).click();
  await page.getByRole("textbox", { name: /new project name/i }).fill("Research");
  await page.getByRole("button", { name: /save name/i }).click();
  const renamed = page.getByRole("link", { name: "Research", exact: true });
  await expect(renamed).toBeVisible();
  expect(await renamed.getAttribute("href")).toBe(workspaceUrl);
  await expect(oldLink).toHaveCount(0);

  const remove = page.getByRole("button", { name: /delete project/i });
  const dialog = page.getByRole("alertdialog");
  await remove.click();
  await expect(dialog).toContainText("Research");
  const cancel = dialog.getByRole("button", { name: /cancel/i });
  await cancel.focus();
  await cancel.press("Enter");
  await expect(renamed).toBeVisible();
  await remove.click();
  await dialog.getByRole("button", { name: /delete/i }).click();
  await expect(renamed).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  await expect(renamed).toHaveCount(0);
});

test("offers an accessible retry after a failed dashboard read", async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (this === window.sessionStorage) {
        Storage.prototype.getItem = read;
        throw new DOMException("Temporary read failure", "SecurityError");
      }
      return read.call(this, key);
    };
  });
  await page.goto("/projects");
  const readError = page.getByRole("alert").filter({ hasText: /unable|could not|couldn.t|failed|unavailable|try again/i });
  await expect(readError).toBeVisible();
  await expect(page.getByText("No projects yet.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /retry/i }).click();
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  await expect(readError).not.toBeVisible();
});

for (const mode of ["Auto Detect", "Preferred Type", "Locked Type"] as const) {
  test(`preserves raw capture text and the ${mode} hint across refresh`, async ({ page }) => {
    await openWorkspace(page);
    const editor = page.getByRole("textbox", { name: /capture text/i });
    const rawText = "  Maybe use PostgreSQL.\n  Compare alternatives.  ";
    await editor.fill(rawText);
    const hint = page.getByRole("radio", { name: mode, exact: true });
    if (mode === "Auto Detect") {
      await expect(hint).toBeChecked();
    } else {
      await hint.check();
      await page.getByRole("combobox", { name: /record type/i }).selectOption("idea");
    }

    await page.getByRole("button", { name: /add capture/i }).click();
    await expect(editor).toHaveValue("");
    await page.reload();
    await page.getByRole("tab", { name: /capture history/i }).click();
    const history = page.getByRole("tabpanel", { name: /capture history/i });
    const entry = history.getByText(rawText, { exact: true });
    await expect(entry).toHaveCount(1);
    // The text locator normalizes whitespace; the captured source must keep it.
    expect(await entry.textContent()).toBe(rawText);
    await expect(history).toContainText(mode);
    if (mode !== "Auto Detect") await expect(history).toContainText(/idea/i);

    await page.getByRole("tab", { name: "Records", exact: true }).click();
    const records = page.getByRole("tabpanel", { name: "Records", exact: true });
    await expect(records).toContainText(/no records/i);
    await expect(records.getByText(rawText, { exact: true })).toHaveCount(0);
  });
}

test("rejects blank capture text and requires a type for a locked hint", async ({ page }) => {
  await openWorkspace(page);
  const editor = page.getByRole("textbox", { name: /capture text/i });
  const submit = page.getByRole("button", { name: /add capture/i });
  await editor.fill("  \n ");
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: /text/i })).toBeVisible();
  await editor.fill("Investigate the database.");
  await page.getByRole("radio", { name: "Locked Type", exact: true }).check();
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: /type/i })).toBeVisible();
  await expect(editor).toHaveValue("Investigate the database.");
});

test("retains the draft and retries an unacknowledged capture exactly once", async ({ page }) => {
  await openWorkspace(page);
  const editor = page.getByRole("textbox", { name: /capture text/i });
  const rawText = "Check the migration plan.";
  await editor.fill(rawText);
  // Model a lost acknowledgement: the write takes effect, but the caller sees
  // an error. Repeating the pending submission must reuse its idempotency key.
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      write.call(this, key, value);
      if (this === window.sessionStorage) {
        Storage.prototype.setItem = write;
        throw new Error("Lost acknowledgement");
      }
    };
  });
  await page.getByRole("button", { name: /add capture/i }).click();
  await expect(page.getByRole("alert").filter({ hasText: /capture|retry|try again/i })).toBeVisible();
  await expect(editor).toHaveValue(rawText);
  await page.getByRole("button", { name: /retry/i }).click();
  await expect(editor).toHaveValue("");
  await page.reload();
  await page.getByRole("tab", { name: /capture history/i }).click();
  await expect(page.getByRole("tabpanel").getByText(rawText, { exact: true })).toHaveCount(1);
});

test("keeps keyboard focus in the workflow after rename, tabs and deletion", async ({ page }) => {
  await page.goto("/projects");
  const project = await createProject(page, "Keyboard notes");
  await page.getByRole("button", { name: "Rename" }).press("Enter");
  await expect(page.getByLabel("New project name")).toBeFocused();
  await page.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(project).toBeFocused();
  await project.press("Enter");
  const records = page.getByRole("tab", { name: "Records", exact: true });
  const history = page.getByRole("tab", { name: "Capture History" });
  await records.press("ArrowRight");
  await expect(history).toBeFocused();
  await expect(history).toHaveAttribute("aria-selected", "true");
  await history.press("Home");
  await expect(records).toBeFocused();
  await page.getByRole("link", { name: /all projects/i }).press("Enter");

  const remove = page.getByRole("button", { name: "Delete project" });
  await remove.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  await dialog.getByRole("button", { name: "Delete project" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Your projects" })).toBeFocused();
});
