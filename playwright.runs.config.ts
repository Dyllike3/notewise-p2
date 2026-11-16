import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/runs-browser",
  forbidOnly: !!process.env.CI,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3192", browserName: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 375, height: 812 } } },
  ],
  webServer: [
    { command: "node tests/fixtures/runs-auth-server.mjs", url: "http://127.0.0.1:3193/health" },
    { command: "npm run start -- --hostname 127.0.0.1 --port 3192", url: "http://127.0.0.1:3192/login",
      env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3193", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "runs-test-fixture",
        AI_BASE_URL: "http://127.0.0.1:3193/v1", AI_MODEL: "fixture", AI_API_KEY: "loopback-only",
        AI_WRITE_SECRET: "loopback-only-writer", NEXT_TELEMETRY_DISABLED: "1" } },
  ],
});
