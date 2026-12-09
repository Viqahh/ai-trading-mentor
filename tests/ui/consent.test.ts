import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";

// D-103 versioned beta terms in the real MentorApp (API mocked): an account that agreed to an older version sees the
// updated-terms notice, the current terms, the "Beta · AI aktif dengan kuota" badge, and agreeing posts the version shown.
const convId = "0b9f5a52-6a43-4a8e-9c55-1f2f3f0b6a11";
const access = { flows: [], conversationId: null, reason: null, production: true, beta: true, consentRequired: true, reconsent: true, termsVersion: "beta-2" };
let server: ViteDevServer, browser: Browser, dir: string, url: string;
beforeAll(async () => {
  dir = mkdtempSync(path.resolve(".ta2-ui-consent-"));
  writeFileSync(path.join(dir, "index.html"), '<div id="root"></div><script type="module" src="./app.tsx"></script>');
  writeFileSync(path.join(dir, "app.tsx"), `import React from 'react';import {createRoot} from 'react-dom/client';import MentorApp from '../src/mentor/ui/MentorApp';import '../src/app/globals.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><MentorApp testProvider={false} imageEnabled={false} historicalEnabled={false} liveScope="beta" liveAccess={${JSON.stringify(access)}}/></React.StrictMode>);`);
  const config: InlineConfig = { configFile: false, root: process.cwd(), resolve: { alias: { "@": path.resolve("src") } },
    define: { "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify("http://127.0.0.1:54321"), "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify("test-anon-key") },
    oxc: { jsx: { runtime: "automatic" } }, server: { host: "127.0.0.1", port: 0 } };
  server = await createServer(config);
  await server.listen();
  const address = server.httpServer!.address();
  if (!address || typeof address === "string") throw new Error("No server address");
  url = `http://127.0.0.1:${address.port}/${path.basename(dir)}/index.html?c=${convId}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
}, 60_000);
afterAll(async () => { await browser?.close(); await server?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

describe("re-consent to updated beta terms", () => {
  it("shows the notice and current terms, blocks AI until agreed, and sends the displayed version", async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } }), errors: string[] = [], posts: unknown[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/tradingview-widget.com/**", (r) => r.abort());
    await page.route("**/s3.tradingview.com/**", (r) => r.abort());
    await page.route("**/api/mentor/**", (route) => {
      const req = route.request(), p = new URL(req.url()).pathname;
      if (p.endsWith("/live") && req.method() === "POST") { posts.push(JSON.parse(req.postData() ?? "{}"));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...access, consentRequired: false, reconsent: false, flows: ["TEXT"], actions: { TEXT: 10, IMAGE: 2, SEARCH: 3 } }) }); }
      const body = p.endsWith("/live") ? access : p.endsWith("/preferences") ? { config: DEFAULT_PREFERENCES, revision: 0 }
        : p.endsWith("/conversations") && req.method() === "POST" ? { conversation_id: convId }
        : { conversation_id: convId, state: INITIAL_STATE, state_version: 1, turns: [], next_cursor: null };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto(url);
    await browserExpect(page.getByText("Beta · AI aktif dengan kuota")).toBeVisible();
    await browserExpect(page.getByTestId("reconsent")).toContainText("Ketentuan diperbarui");
    await browserExpect(page.getByText(/halaman Kontak & data/)).toBeVisible();
    await page.getByRole("button", { name: "Saya setuju dengan ketentuan penggunaan AI" }).click();
    await browserExpect(page.getByText(/AI tersedia · sisa hari ini: 10 pertanyaan/)).toBeVisible();
    expect(posts).toEqual([{ terms_version: "beta-2" }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    await page.close();
  });
});
