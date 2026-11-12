import { combineChunks, createChunks } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { createLocalTestUser, signIn, freshCredentials, localTestAuth } from "../fixtures/authenticated";
import type { Project } from "../../src/types/api";

const workspacePath = "/projects/00000000-0000-4000-8000-000000000001";

async function expectLoginRedirect(request: APIRequestContext, path: string, cookie?: string) {
  const response = await request.get(path, {
    maxRedirects: 0,
    headers: cookie ? { cookie } : {},
  });
  expect([302, 303, 307, 308], `First HTTP response for ${path} was ${response.status()}`).toContain(response.status());
  expect(response.headers()["cache-control"]).toContain("no-store");
  const location = response.headers().location;
  expect(location).toBeTruthy();
  const destination = new URL(location, response.url());
  expect(destination.origin).toBe(new URL(response.url()).origin);
  expect(destination.pathname).toBe("/login");
}

for (const path of ["/projects", workspacePath]) {
  test(`redirects a guest on the server for ${path}`, async ({ request }) => {
    await expectLoginRedirect(request, path);
  });
}

test("takes a guest from the home page to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
  await expect(page.getByRole("heading", { name: "Projects Dashboard" })).toHaveCount(0);
});

function sessionCookie(value: string) {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
  return `sb-${url.hostname.split(".")[0]}-auth-token=${value}`;
}

test("rejects a malformed session cookie on a direct workspace request", async ({ request }) => {
  await expectLoginRedirect(request, workspacePath, sessionCookie("base64-!invalid!"));
});

test("rejects an unexpired session with a forged subject and invalid signature", async ({ request }) => {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const sub = randomUUID();
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [encode({ alg: "HS256", typ: "JWT" }), encode({ sub, exp, aud: "authenticated", role: "authenticated" }),
    Buffer.alloc(32).toString("base64url")].join(".");
  const value = encode({
    access_token: token, refresh_token: randomUUID(), expires_at: exp, expires_in: 3600,
    token_type: "bearer", user: { id: sub, role: "authenticated" },
  });
  await expectLoginRedirect(request, "/projects", sessionCookie("base64-" + value));
});

test("offers a labeled email and masked password for sign-in", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("textbox", { name: /email/i })).toHaveAttribute("type", "email");
  await expect(page.getByLabel(/^password$/i)).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeEnabled();
});

test("offers an accessible signup action on the login page", async ({ page }) => {
  await page.goto("/login");
  const signup = /^(sign up|create account)$/i;
  const action = page.getByRole("button", { name: signup }).or(page.getByRole("link", { name: signup }));
  await expect(action).toBeVisible();
  await action.focus();
  await expect(action).toBeFocused();
});

test("sign-out denies the previous workspace and a second user in the same tab starts isolated", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible();

  const anonymous: Project = {
    id: randomUUID(), name: "Before authentication", description: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  await page.evaluate(project => {
    sessionStorage.setItem("notewise.workspace.mock.v1", JSON.stringify({
      projects: [project], captures: [], records: [], captureKeys: [],
    }));
  }, anonymous);
  const alice = await createLocalTestUser(page.request);
  const bob = await createLocalTestUser(page.request);
  await signIn(page, alice);
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Project name", exact: true }).fill("Alice project");
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  await page.getByRole("link", { name: "Alice project", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Alice project", exact: true })).toBeVisible();
  const aliceWorkspace = new URL(page.url()).pathname;
  const editor = page.getByRole("textbox", { name: /capture text/i });
  await editor.fill("Alice private capture");
  await page.getByRole("button", { name: /add capture/i }).click();
  await expect(page.getByText("Alice private capture", { exact: true })).toBeVisible();
  await editor.fill("Alice unfinished draft");

  await page.getByRole("button", { name: /^sign out$/i }).click();
  await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
  await expectLoginRedirect(page.request, aliceWorkspace);
  await signIn(page, bob);
  await expect(page.getByText("No projects yet.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Alice project", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: anonymous.name, exact: true })).toHaveCount(0);
  await page.goto(aliceWorkspace);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Project not found.");
  await expect(page.getByText("Alice private capture", { exact: true })).toHaveCount(0);
  await expect(editor).toHaveCount(0);
  await page.goto("/projects");
  await page.getByRole("textbox", { name: "Project name", exact: true }).fill("Bob project");
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  await page.getByRole("link", { name: "Bob project", exact: true }).click();
  await expect(editor).toHaveValue("");
  await page.getByRole("tab", { name: /capture history/i }).click();
  await expect(page.getByRole("tabpanel")).toContainText(/no captures yet/i);
});

test("invalid credentials leave the workspace protected and show an accessible error", async ({ page }) => {
  localTestAuth();
  const unknown = freshCredentials();
  await page.goto("/login");
  await page.getByLabel("Email").fill(unknown.email);
  await page.getByLabel("Password", { exact: true }).fill(unknown.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText(/unable to sign in/i);
  await expectLoginRedirect(page.request, "/projects");
});

test("signs up through the UI and refreshes a real local session across requests", async ({ page, context }) => {
  const { url } = localTestAuth();
  const account = freshCredentials();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  // Advance the SDK's refresh schedule. Both tokens still come from GoTrue.
  const key = "sb-" + url.hostname.split(".")[0] + "-auth-token";
  const origin = new URL(page.url()).origin;
  const cookies = await context.cookies(origin);
  const encoded = await combineChunks(key, name => cookies.find(c => c.name === name)?.value);
  expect(encoded?.startsWith("base64-")).toBe(true);
  const session = JSON.parse(Buffer.from(encoded!.slice(7), "base64url").toString());
  session.expires_at = 1;
  const chunks = createChunks(key, "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"));
  const original = cookies.find(c => c.name === key || c.name === key + ".0")!;
  for (const item of cookies.filter(c => c.name === key || c.name.startsWith(key + "."))) {
    await context.clearCookies({ name: item.name, domain: item.domain, path: item.path });
  }
  await context.addCookies(chunks.map(chunk => ({ ...original, ...chunk })));
  const response = await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Projects Dashboard" })).toBeVisible();
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const after = await context.cookies(origin);
  const renewed = await combineChunks(key, name => after.find(c => c.name === name)?.value);
  const refreshed = JSON.parse(Buffer.from(renewed!.slice(7), "base64url").toString());
  expect(refreshed.expires_at).toBeGreaterThan(Date.now() / 1000);
  expect(refreshed.refresh_token !== session.refresh_token).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Projects Dashboard" })).toBeVisible();
});
