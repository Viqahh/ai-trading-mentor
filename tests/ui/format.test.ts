// D-103 answer formatting in the real MentorApp (Vite + Chromium, API mocked, no provider): Markdown renders as elements,
// survives a reload (history comes from the stored turns, unchanged), HTML/script and javascript: links never run,
// news citations and "Sumber & detail" still work, and 375px mobile has no horizontal scroll with a usable composer.
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INITIAL_STATE, RESPONSE_SCHEMA_VERSION, TEXT_ONLY_CONTEXT } from "@/mentor/contracts/turn";
import { bindNews, checkNewsDraft, newsOutcome, routeNews, type NewsPlan } from "@/mentor/news";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";

const convId = "7d4c1a52-0f43-4c1e-9a55-2f1f3f0b6a10";
const SHOTS = process.env.FORMAT_SHOTS; // set to a folder to save the before/after screenshot
const CONCEPT = [
  "Untuk pemula, mulai dari **market structure**, **support dan resistance**, dan **risk management**. Konsep *trend* dibaca dari _higher high_.",
  "Langkah ringkas:",
  "1. Tandai swing high dan swing low.",
  "2. Ukur `ATR14` sebelum menentukan **jarak SL**.",
  "- Harga XAU/USD 3664.67 * 2 lot ≠ saran; ema_20_h1 dan risk_per_trade tetap teks.",
  "- Baca [panduan](https://example.com/guide) atau [ini](javascript:window.__xss=1).",
  "<script>window.__xss=1</script><img src=x onerror=\"window.__xss=1\"> **belum ditutup",
  "Kalimat panjang ".repeat(40).trim() + " SuperPanjangTanpaSpasi_".repeat(8),
].join("\n");
const envelope = (content: object, extra: object = {}) => ({ request_id: crypto.randomUUID(), turn_id: crypto.randomUUID(), conversation_id: convId,
  status: "COMPLETED", contexts: [TEXT_ONLY_CONTEXT], preferences_revision: 0, knowledge_version: "mock", response_schema_version: RESPONSE_SCHEMA_VERSION,
  content, annotations: [], evidence: [], state: INITIAL_STATE, state_version: 1, error: null, ...extra });
const turnOf = (msg: string, env: object) => ({ turn_id: crypto.randomUUID(), client_turn_id: crypto.randomUUID(), action: "ASK", user_message: msg, status: "COMPLETED",
  contexts: [TEXT_ONLY_CONTEXT], request: { contexts: [{ source_type: "TEXT_ONLY" }] }, envelope: env });
const concept = turnOf("Apa yang perlu saya pelajari dulu? **ini pesan user** <b>tetap teks</b>", envelope({ turn_intent: "NEW_QUESTION", assessment: null,
  sections: [{ kind: "SUMMARY", text: CONCEPT, context_ids: [], evidence_refs: [] }], annotation_proposals: [], evidence_refs: [], uncertainties: [],
  follow_up: "Mau latihan **menandai swing**?" }));

const p = routeNews("Bagaimana kondisi silver sekarang?", { now: Date.parse("2026-11-26T08:00:00Z") }) as Extract<NewsPlan, { query: string }>;
const news = bindNews(p, [{ title: "Silver market report", url: "https://example.com/silver", description: "Silver demand drew attention as the dollar eased.", pageDate: "2026-11-26T06:00:00Z", beforeCandle: false }], false);
const checked = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [],
  sections: [{ kind: "SUMMARY", text: "Silver mendapat **perhatian** saat dolar melemah menurut laporan yang ditemukan.", context_ids: [], evidence_refs: ["news:1"] }], uncertainties: [] }),
  news, newsOutcome(INITIAL_STATE, p, news));
if (!checked.ok) throw new Error(checked.errors.join("; "));
const newsTurn = turnOf(p.request.message, envelope(checked.outcome.content, { news }));

let server: ViteDevServer, browser: Browser, dir: string, url: string;
beforeAll(async () => {
  dir = mkdtempSync(path.resolve(".ta2-ui-format-"));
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
afterAll(async () => { await browser?.close(); await server?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function open(width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height } }), errors: string[] = [], dialogs: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
  await page.route("**/tradingview-widget.com/**", (r) => r.abort());
  await page.route("**/s3.tradingview.com/**", (r) => r.abort());
  await page.route("**/api/mentor/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = pathname.endsWith("/preferences") ? { config: DEFAULT_PREFERENCES, revision: 0 }
      : pathname.includes("/conversations/") ? { conversation_id: convId, state: INITIAL_STATE, state_version: 1, turns: [concept, newsTurn], next_cursor: null }
      : { flows: ["TEXT"], conversationId: null, reason: null, production: false };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(url);
  return { page, errors, dialogs };
}

async function checkFormatted(page: Page) {
  const ai = page.locator(".msg.ai").first();
  await browserExpect(ai.locator("strong", { hasText: "market structure" })).toBeVisible();
  for (const b of ["support dan resistance", "risk management", "jarak SL"]) await browserExpect(ai.locator("strong", { hasText: b })).toBeVisible();
  await browserExpect(ai.locator("em", { hasText: "trend" })).toBeVisible();
  await browserExpect(ai.locator("em", { hasText: "higher high" })).toBeVisible();
  await browserExpect(ai.locator("code", { hasText: "ATR14" })).toBeVisible();
  await browserExpect(ai.locator("ol > li")).toHaveCount(2);
  await browserExpect(ai.locator("ul > li")).toHaveCount(2);
  const text = await ai.innerText();
  expect(text).not.toMatch(/\*\*market|risk management\*\*|`ATR14`|_higher/);
  expect(text).toContain("3664.67 * 2 lot"); expect(text).toContain("ema_20_h1 dan risk_per_trade");
  expect(text).toContain("**belum ditutup"); // incomplete marker stays readable
  expect(text).toContain("<script>window.__xss=1</script>"); // shown as text
  await browserExpect(ai.getByRole("link", { name: "panduan" })).toHaveAttribute("rel", "noopener noreferrer nofollow");
  await browserExpect(ai.getByRole("link", { name: "panduan" })).toHaveAttribute("target", "_blank");
  await browserExpect(ai.getByRole("link", { name: "ini" })).toHaveCount(0); // javascript: link not an anchor
  expect(await ai.locator("script, img").count()).toBe(0);
  await browserExpect(ai.locator(".follow strong", { hasText: "menandai swing" })).toBeVisible();
  // user message stays literal text
  await browserExpect(page.locator(".msg.user").first()).toHaveText(/\*\*ini pesan user\*\* <b>tetap teks<\/b>/);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
}

describe("answer formatting in the app", () => {
  it.skipIf(!SHOTS)("screenshot only (before/after evidence)", async () => {
    const { page } = await open(900, 1000);
    await browserExpect(page.getByText("Langkah ringkas")).toBeVisible();
    mkdirSync(SHOTS!, { recursive: true });
    await page.locator(".msg.ai").first().screenshot({ path: path.join(SHOTS!, `${process.env.FORMAT_LABEL ?? "after"}.png`) });
    await page.close();
  });
  it.skipIf(Boolean(SHOTS))("desktop: Markdown as elements, safe links, no script; same after reload; news citation and details work", async () => {
    const { page, errors, dialogs } = await open(1440, 900);
    await checkFormatted(page);
    await page.reload();
    await checkFormatted(page);
    const answer = page.locator(".msg.ai").nth(1);
    await browserExpect(answer.locator("strong", { hasText: "perhatian" })).toBeVisible();
    await browserExpect(answer.getByRole("link", { name: "[1]" })).toHaveAttribute("href", "https://example.com/silver");
    await page.getByText("Sumber & detail").click();
    await browserExpect(answer.getByRole("link", { name: "Silver market report" })).toBeVisible();
    await browserExpect(answer.getByText(/dicari .* UTC/)).toBeVisible();
    expect(errors).toEqual([]); expect(dialogs).toEqual([]);
    await page.close();
  });
  it.skipIf(Boolean(SHOTS))("mobile 375px: no horizontal scroll, composer usable, formatting intact", async () => {
    const { page, errors, dialogs } = await open(375, 812);
    await checkFormatted(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const el of await page.locator(".msg.ai").all()) { const b = await el.boundingBox(); expect(b!.x + b!.width).toBeLessThanOrEqual(375); }
    const box = page.getByRole("textbox").last();
    await box.scrollIntoViewIfNeeded();
    await box.fill("Apa itu ATR?");
    await browserExpect(box).toHaveValue("Apa itu ATR?");
    await browserExpect(page.getByRole("button", { name: /Kirim/ })).toBeEnabled();
    expect(errors).toEqual([]); expect(dialogs).toEqual([]);
    await page.close();
  });
});
