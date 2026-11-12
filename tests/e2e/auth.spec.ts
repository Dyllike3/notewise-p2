import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Project } from "../../src/types/api";

const workspacePath = "/projects/00000000-0000-4000-8000-000000000001";

async function expectLoginRedirect(request: APIRequestContext, path: string, cookie?: string) {
  const response = await request.get(path, {
    maxRedirects: 0,
    headers: cookie ? { cookie } : {},
  });
  expect([302, 303, 307, 308], `First HTTP response for ${path} was ${response.status()}`).toContain(response.status());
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

// Integration fixture for a disposable local Supabase Auth instance with
// email confirmations disabled. Each run uses new users and public API access.
async function createLocalTestUser(request: APIRequestContext) {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !publishableKey) {
    throw new Error("Account-switch testing requires local test Supabase and its publishable key.");
  }
  const credentials = { email: `issue3-${randomUUID()}@example.test`, password: randomUUID() + "aA1!" };
  const response = await request.post(new URL("/auth/v1/signup", url).href, {
    data: credentials, headers: { apikey: publishableKey }, maxRedirects: 0,
  });
  expect(response.ok(), `Local test signup returned ${response.status()}`).toBe(true);
  return credentials;
}

async function signIn(page: Page, credentials: { email: string; password: string }) {
  await page.getByRole("textbox", { name: /email/i }).fill(credentials.email);
  await page.getByLabel(/^password$/i).fill(credentials.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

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
  await expect(page.getByRole("heading", { name: "Alice project" })).toBeVisible();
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
  await expect(page.getByRole("alert")).toContainText(/project not found/i);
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
