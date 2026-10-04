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
    env: { MENTOR_TEST_PROVIDER: "1", GEMINI_API_KEY: "" },
  },
});
