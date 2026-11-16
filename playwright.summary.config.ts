import { defineConfig } from "@playwright/test";

// No hosted accounts, databases or provider calls. The normal test:e2e suite
// continues to test the actual disposable Supabase integration separately.
export default defineConfig({
  testDir: "./tests/summary-browser",
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://127.0.0.1:3194", browserName: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 375, height: 812 } } },
  ],
  webServer: [
    { command: "node tests/fixtures/review-auth-server.mjs", url: "http://127.0.0.1:3193/health" },
    { command: "npm run start -- --hostname 127.0.0.1 --port 3194", url: "http://127.0.0.1:3194/login",
      env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3193", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "review-test-fixture",
        AI_API_KEY: "", AI_BASE_URL: "", AI_WRITE_SECRET: "", NEXT_TELEMETRY_DISABLED: "1" } },
  ],
});
