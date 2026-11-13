import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";

const authUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (authUrl && !["127.0.0.1", "localhost", "[::1]"].includes(new URL(authUrl).hostname)) {
  throw new Error("Use a disposable local Supabase instance for browser tests.");
}

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL, browserName: "chromium" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { viewport: { width: 375, height: 812 } } },
  ],
  webServer: [{ command: "node tests/fixtures/ai-server.mjs", url: "http://127.0.0.1:3188/health" }, {
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    // Override .env.local for the test server, including when no local service is configured.
    env: {
      AI_BASE_URL: "http://127.0.0.1:3188/v1",
      AI_API_KEY: "loopback-fixture",
      AI_MODEL: "fixture",
      AI_WRITE_SECRET: process.env.NOTEWISE_TEST_WRITER ?? "local-e2e-only",
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    },
    url: baseURL + "/login",
  }],
});
