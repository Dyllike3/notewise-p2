import { expect, test } from "@playwright/test";
import { createLocalTestUser, freshCredentials, localTestAuth, signIn } from "../fixtures/authenticated";
import type { OverviewRecord } from "../../src/types/api";

test("completes the reviewed workspace journey and isolates the next signed-in account", async ({ page }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(12_000);
  localTestAuth();
  const account = freshCredentials();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const link = (name: RegExp) => page.getByRole("link", { name });
  const back = () => link(/Back to Workspace/i).click();
  const generations: string[] = [];
  page.on("request", req => {
    if (req.method() === "POST" && /\/(advance|refresh|re-evaluate|organize)$/.test(new URL(req.url()).pathname)) {
      generations.push(new URL(req.url()).pathname);
    }
  });
  await page.goto("/login");
  await button("Sign up").click();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await button("Sign up").click();
  await expect(page).toHaveURL(/\/projects$/);
  await button("Sign out").click();
  await signIn(page, account);
  await page.getByLabel("Project name", { exact: true }).fill("Storage research");
  await button("Create project").click();
  await link(/^Storage research$/).click();
  await expect(page).toHaveURL(/\/projects\/[\da-f-]{36}$/);
  const workspace = new URL(page.url()).pathname;
  const first = "Maybe use PostgreSQL.", second = "Maybe use PostgreSQL. A second note.";
  for (const text of [first, second]) {
    await page.getByLabel("Capture text").fill(text);
    await button("Add capture").click();
    await expect(page.getByRole("tabpanel").getByText(text, { exact: true })).toBeVisible();
  }
  await link(/Manage approved Topics/).click();
  for (const name of ["Drafts", "Distributed systems"]) {
    await page.getByLabel("New Topic name").fill(name);
    await button("Approve new Topic").click();
    await expect(page.getByLabel("Rename " + name)).toBeEnabled();
  }
  await back();
  await link(/Organize Project/).click();
  await button("Organize New").click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
  expect(generations).toHaveLength(0);
  for (const expected of ["1", "2"]) {
    await button("Process next target").click();
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", expected);
  }
  await expect(page.getByText("Generation finished.")).toBeVisible();
  await link(/Review this run/).click();
  await expect(page).toHaveURL(/\/review\?run=/);
  await expect(page.getByRole("heading", {name:"Review project knowledge"})).toBeVisible();
  await page.reload();
  const pending = page.getByRole("article");
  // Choose the source by its immutable excerpt, independent of proposal ordering.
  const original = pending.filter({ has: page.locator("blockquote").filter({ hasText: /^Maybe use PostgreSQL\.$/ }) });
  await original.getByLabel("Reviewed title").fill("Storage candidate");
  await original.getByLabel("Approved Topic").selectOption({label:"Drafts"});
  await original.getByRole("button", {name:"Accept reviewed proposal"}).click();
  await expect(original.getByText("Record saved.")).toBeVisible();
  const rejected = pending.filter({ has: page.locator("blockquote").filter({ hasText: second }) });
  await rejected.getByRole("button", {name:"Reject proposal"}).click();
  await expect(rejected.getByText("Proposal rejected.")).toBeVisible();
  expect(generations).toHaveLength(2);
  await back();
  await link(/Project Overview/).click();
  await button("Group by Type").click();
  await expect(page.getByText("Storage candidate", {exact:true})).toBeVisible();
  await button("Group by Topic").click();
  await page.getByText("Storage candidate", {exact:true}).click();
  await link(/View original capture/).click();
  await expect(page.getByLabel("Original capture text")).toHaveText(first);
  await link(/Back to Overview/).click();
  await back();
  await link(/Manage approved Topics/).click();
  await page.getByLabel("Rename Drafts").fill("Design");
  await button("Save name for Drafts").click();
  await expect(page.getByLabel("Rename Design")).toBeEnabled();
  await page.getByLabel("Merge source").selectOption({label:"Design"});
  await page.getByLabel("Merge destination").selectOption({label:"Distributed systems"});
  await button("Preview merge").click();
  await expect(button("Confirm merge")).toBeDisabled();
  await page.getByLabel("I confirm this Topic merge").check();
  await button("Confirm merge").click();
  await expect(page.getByText("1 of 4 Topic slots")).toBeVisible();
  await back();
  await link(/Read Project Summary/).click();
  await expect(page.getByText("No saved Summary yet.")).toBeVisible();
  await button("Refresh Summary").click();
  await link(/Record source · version/).click();
  await expect(page.getByLabel("Source text")).toContainText("PostgreSQL");
  await link(/Back to Summary/).click();
  await expect(link(/Record source · version/)).toBeVisible();
  await back();
  await page.getByRole("tab", {name:"Records"}).click();
  for (const [title, body, topic] of [
    ["Ordering", "Vector clocks order events.", "Distributed systems"],
    ["Clocks", "Vector clocks track events.", ""],
  ]) {
    await button("New manual record").click();
    await page.getByLabel("Record Type").selectOption("reference");
    await page.getByLabel("Topic (optional legacy label)").fill(topic);
    await page.getByLabel("Record title").fill(title);
    await page.getByLabel("Record body").fill(body);
    await button("Save manual record").click();
    await expect(page.getByRole("heading", {name:title, exact:true})).toBeVisible();
    await button("New manual record").click();
  }
  const overview = async (): Promise<OverviewRecord[]> => {
    const response = await page.request.get("/api/v2" + workspace + "/overview?groupBy=type");
    expect(response.status()).toBe(200);
    return (await response.json()).data;
  };
  const before = await overview();
  await link(/Review saved proposals/).click();
  await button("Re-evaluate Clocks").click();
  await button("Review proposed change").click();
  await expect(page.getByRole("region", {name:"Before"})).toContainText("Vector clocks track events.");
  expect(await overview()).toEqual(before);
  await page.reload();
  await button("Accept reviewed proposal").click();
  await expect(page.getByText("Record saved.", {exact:true})).toBeVisible();
  await page.reload();
  const after = await overview();
  expect(after.filter(r => r.title !== "Clocks")).toEqual(before.filter(r => r.title !== "Clocks"));
  expect(after.find(r => r.title === "Clocks")).toMatchObject({topic:"Distributed systems",version:2,body:"Vector clocks track events."});
  expect(generations.map(p => p.split("/").pop())).toEqual(["advance","advance","refresh","re-evaluate"]);
  const other = await createLocalTestUser(page.request);
  await button("Sign out").click();
  await signIn(page, other);
  await expect(link(/^Storage research$/)).toHaveCount(0);
  await page.goto(workspace);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Project not found.");
  expect((await page.request.get("/api/v1" + workspace + "/captures")).status()).toBe(404);
});
