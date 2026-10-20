// Global setup: `next dev` compiles each route on its first request. On a fresh 2-vCPU CI runner that first compile can
// outlast a test's 5 s expect window (CI runs 39354163261 and 39354689861: the first tests on a new server timed out
// waiting for a navigation that was still in flight; the same tests passed once the server was warm). Visit every page
// and route handler once before the tests, through real requests, and print how long each first hit took.
import { chromium, type FullConfig } from "@playwright/test";

export default async function warmup(config: FullConfig) {
  process.loadEnvFile(".env.local");
  const base = config.projects[0].use.baseURL!;
  const t = async (label: string, step: () => Promise<unknown>) => {
    const start = Date.now();
    await step();
    console.log(`[warmup] ${label}: ${Date.now() - start} ms`);
  };
  // Route handlers: a signed-out GET compiles the module and answers 401/405 — no data is created.
  const id = "00000000-0000-4000-8000-000000000000";
  for (const path of ["/api/mentor/conversations", `/api/mentor/conversations/${id}`, `/api/mentor/conversations/${id}/turns`,
    `/api/mentor/conversations/${id}/attachments`, `/api/mentor/attachments/${id}`, `/api/mentor/attachments/${id}/content`,
    "/api/mentor/preferences", "/api/mentor/snapshots", `/api/mentor/snapshots/${id}`, "/api/mentor/live", "/api/mentor/live/test-image",
    "/api/auth/signup", "/api/auth/resend", "/api/auth/recover", "/api/auth/password", "/auth/callback"])
    await t(path, () => fetch(base + path, { redirect: "manual" }).then((r) => r.arrayBuffer()));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const path of ["/login", "/signup", "/signup/resend", "/forgot"]) await t(path, () => page.goto(base + path));
  await t("login → / (conversation ready)", async () => {
    await page.goto(base + "/login");
    await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
    await page.getByLabel("Password").fill(process.env.DEV_USER_PASSWORD!);
    const ready = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname.startsWith("/api/mentor/conversations/") && r.ok());
    await page.getByRole("button", { name: "Masuk" }).click();
    await page.waitForURL(base + "/");
    await ready;
  });
  await t("/learn", () => page.goto(base + "/learn"));
  await t("/auth/password", () => page.goto(base + "/auth/password"));
  await browser.close();
}
