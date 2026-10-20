import { defineConfig, devices } from "@playwright/test";

// e2e uses the deterministic test provider: it checks app mechanics, not mentor quality (Gate B).
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  // `next dev` compiles routes lazily; warm them once so first-compile time is not measured by a test's expect window.
  globalSetup: "./e2e/warmup.ts",
  use: { baseURL: "http://127.0.0.1:3100", ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
  webServer: {
    command: "npx next dev -p 3100 -H 127.0.0.1",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: false,
    stdout: "pipe", // compile times ("Compiled … in Xs") appear in the CI log
    timeout: 120_000,
    // Daily turn limit is covered by tests/db; a high limit keeps repeated local e2e runs from tripping it.
    // Image upload/turns are enabled only on this test server (test provider; production default stays false).
    env: { MENTOR_TEST_PROVIDER: "1", OPENAI_API_KEY: "", GEMINI_API_KEY: "", MENTOR_DAILY_TURN_LIMIT: "10000", MENTOR_APP_ORIGIN: "http://127.0.0.1:3100", MENTOR_IMAGE_ENABLED: "true",
      MENTOR_DAILY_UPLOAD_LIMIT: "10000", MENTOR_DAILY_IMAGE_LIMIT: "10000", MENTOR_RATE_SCALE: "1000", MENTOR_SIGNUP_ALLOWLIST: "@m2.example.test" }, // M1 limits: tests/db + load test
  },
});
