import { randomUUID } from "node:crypto";
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

// Integration fixture for a disposable local Supabase Auth instance with
// email confirmations disabled. Each run uses new users and public API access.
export function localTestAuth() {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !process.env.NEXT_PUBLIC_SUPABASE_URL || !publishableKey) {
    throw new Error("Authenticated E2E requires a disposable loopback Supabase instance and its publishable key.");
  }
  return { url, publishableKey };
}

export function freshCredentials() {
  return { email: `issue3-${randomUUID()}@example.test`, password: randomUUID() + "aA1!" };
}

export async function createLocalTestUser(request: APIRequestContext) {
  const { url, publishableKey } = localTestAuth();
  const credentials = freshCredentials();
  const response = await request.post(new URL("/auth/v1/signup", url).href, {
    data: credentials, headers: { apikey: publishableKey }, maxRedirects: 0,
  });
  expect(response.ok(), `Local test signup returned ${response.status()}`).toBe(true);
  return credentials;
}

export async function signIn(page: Page, credentials: { email: string; password: string }) {
  await page.getByRole("textbox", { name: /email/i }).fill(credentials.email);
  await page.getByLabel(/^password$/i).fill(credentials.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

export const test = base.extend({
  page: async ({ page }, runTest) => {
    const account = await createLocalTestUser(page.request);
    await page.goto("/login");
    await signIn(page, account);
    await runTest(page);
  },
});
export { expect, type Page };
