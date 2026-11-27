import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INITIAL_STATE, RESPONSE_SCHEMA_VERSION, TEXT_ONLY_CONTEXT } from "@/mentor/contracts/turn";
import { bindNews, checkNewsDraft, newsOutcome, routeNews, type NewsPlan } from "@/mentor/news";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";

const convId = "65c75f51-c705-427d-854d-d5eb00389bac";
const p = routeNews("Bagaimana kondisi silver sekarang?", { now: Date.parse("2026-11-26T08:00:00Z") }) as Extract<NewsPlan, { query: string }>;
const news = bindNews(p, [{ title: "Silver market report", url: "https://example.com/silver", description: "Silver demand drew attention as the dollar eased.", pageDate: "2026-11-26T06:00:00Z", beforeCandle: false }], false);
const checked = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [],
  sections: [{ kind: "SUMMARY", text: "Silver mendapat perhatian saat dolar melemah menurut laporan yang ditemukan.", context_ids: [], evidence_refs: ["news:1"] }], uncertainties: [] }),
  news, newsOutcome(INITIAL_STATE, p, news));
if (!checked.ok) throw new Error(checked.errors.join("; "));
const turn = { turn_id: crypto.randomUUID(), client_turn_id: crypto.randomUUID(), action: "ASK", user_message: p.request.message, status: "COMPLETED",
  contexts: [TEXT_ONLY_CONTEXT], request: { contexts: [{ source_type: "TEXT_ONLY" }] }, envelope: { request_id: crypto.randomUUID(), turn_id: crypto.randomUUID(), conversation_id: convId,
    status: "COMPLETED", contexts: [TEXT_ONLY_CONTEXT], preferences_revision: 0, knowledge_version: "mock", response_schema_version: RESPONSE_SCHEMA_VERSION,
    content: checked.outcome.content, news, annotations: [], evidence: [], state: INITIAL_STATE, state_version: 1, error: null } };

let server: ViteDevServer, browser: Browser, page: Page, dir: string, url: string;
beforeAll(async () => {
  dir = mkdtempSync(path.resolve(".ta2-ui-news-"));
  writeFileSync(path.join(dir, "index.html"), '<div id="root"></div><script type="module" src="./app.tsx"></script>');
  writeFileSync(path.join(dir, "app.tsx"), `import React from 'react';import {createRoot} from 'react-dom/client';import MentorApp from '../src/mentor/ui/MentorApp';import '../src/app/globals.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><MentorApp testProvider={true} imageEnabled={false} historicalEnabled={false}/></React.StrictMode>);`);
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
afterAll(async () => { await page?.close(); await browser?.close(); await server?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

describe("news source display", () => {
  it("links the cited source in the answer and folds search details", async () => {
    page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/mentor/**", (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const body = pathname.endsWith("/preferences") ? { config: DEFAULT_PREFERENCES, revision: 0 }
        : pathname.includes("/conversations/") ? { conversation_id: convId, state: INITIAL_STATE, state_version: 1, turns: [turn], next_cursor: null }
        : { flows: ["TEXT"], conversationId: null, reason: null, production: false };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto(url);
    const answer = page.getByText("Silver mendapat perhatian saat dolar melemah menurut laporan yang ditemukan.");
    await browserExpect(answer).toBeVisible();
    await browserExpect(answer.getByRole("link", { name: "[1]" })).toHaveAttribute("href", "https://example.com/silver");
    const details = page.getByText("Sumber & detail").locator("..");
    await browserExpect(details).not.toHaveAttribute("open", "");
    await page.getByText("Sumber & detail").click();
    await browserExpect(details.getByRole("link", { name: "Silver market report" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
