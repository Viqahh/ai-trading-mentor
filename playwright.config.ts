import { defineConfig, devices } from "@playwright/test";

// e2e uses the deterministic test provider: it checks app mechanics, not mentor quality (Gate B).
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: "http://127.0.0.1:3100", ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
  webServer: {
    command: "npx next dev -p 3100 -H 127.0.0.1",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: false,
    timeout: 120_000,
    // Daily turn limit is covered by tests/db; a high limit keeps repeated local e2e runs from tripping it.
    // Image upload is enabled only on this test server (API test below); the UI has no upload yet (TA3 part 1).
    env: { MENTOR_TEST_PROVIDER: "1", GEMINI_API_KEY: "", MENTOR_DAILY_TURN_LIMIT: "10000", MENTOR_APP_ORIGIN: "http://127.0.0.1:3100", MENTOR_IMAGE_ENABLED: "true" },
  },
});
