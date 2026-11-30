// D-99 UI in the real component (Vite + Chromium, API mocked, no provider): three opening shortcuts, the "Jelaskan chart ini"
// suggestion only with an available image (fills the composer, sends nothing), the scenario card from envelope.market, and the
// Market/Aset aktif panels that load on click only (no polling). Desktop and mobile widths.
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser, type Page } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { INITIAL_STATE, RESPONSE_SCHEMA_VERSION } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { marketOutcome, marketPayload, type MarketPayload } from "@/mentor/market/chat";
import { marketConfig, type Candle } from "@/mentor/market/data";

const PNG = readFileSync("fixtures/ta3/clear.png");
const convId = "62116a85-b174-4421-8d09-e4722e687509", H = 3_600_000, NOW = Date.now();
const end = Math.floor(NOW / H) * H;
const f = (i: number) => (i <= 108 ? 2000 + 2 * i : i <= 115 ? 2216 - 4 * (i - 108) : 2188 + (i - 115));
const candles: Candle[] = Array.from({ length: 120 }, (_, i) => { const t = end - (119 - i) * H, c = f(i), o = f(i - 1);
  return { t, o, c, h: Math.max(o, c) + 1 + (c > o ? 1 : 0), l: Math.min(o, c) - 1 - (c < o ? 1 : 0) }; });
let server: ViteDevServer, browser: Browser, dir: string, url: string, payload: MarketPayload, active: MarketPayload;
let page: Page, pageErrors: string[], calls: { turns: number; market: number }, draft: object | null, turns: object[];

beforeAll(async () => {
  const deps = { cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, now: () => NOW,
    adapters: { twelvedata: { credits: 1, candles: async () => candles, quote: async () => ({ price: f(118), price_type: "PROVIDER_LAST" as const, bid: null, ask: null, mid: null,
      market_time: new Date(NOW - 30_000).toISOString(), market_open: true, change_pct_24h: null, quote_volume_24h: null }) } } };
  payload = await marketPayload({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1", explain: false }, deps);
  active = await marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, { ...deps, cfg: { ...deps.cfg, mock: true } });
  dir = mkdtempSync(path.resolve(".ta2-ui-market-"));
  writeFileSync(path.join(dir, "index.html"), '<div id="root"></div><script type="module" src="./app.tsx"></script>');
  writeFileSync(path.join(dir, "app.tsx"), `import React from 'react';import {createRoot} from 'react-dom/client';import MentorApp from '../src/mentor/ui/MentorApp';import '../src/app/globals.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><MentorApp testProvider={true} imageEnabled={true} historicalEnabled={false} marketEnabled={true}/></React.StrictMode>);`);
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
afterEach(async () => { expect(pageErrors).toEqual([]); await page?.close(); });

async function open(width = 1440, height = 900, withTurns: object[] = [], clock = false) {
  pageErrors = []; calls = { turns: 0, market: 0 }; draft = null; turns = withTurns;
  page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("**/api/mentor/attachments/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route("**/tradingview-widget.com/**", (r) => r.abort());
  await page.route("**/s3.tradingview.com/**", (r) => r.abort());
  await page.route("**/api/mentor/**", async (route) => {
    const req = route.request(), p = new URL(req.url()).pathname, q = new URL(req.url()).searchParams;
    const reply = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (p.endsWith("/market")) { calls.market++; return reply(q.get("view") === "active" ? active : payload); }
    if (p.endsWith("/attachments") && req.method() === "POST") {
      draft = { attachment_id: crypto.randomUUID(), status: "DRAFT", mime: "image/png", byte_size: PNG.length, width: 960, height: 540,
        created_at: new Date().toISOString(), sent_at: null, expires_at: "2126-01-01T00:00:00.000Z", available: true };
      return reply(draft);
    }
    if (p.endsWith("/turns")) { calls.turns++; return route.fulfill({ status: 500, body: "{}" }); }
    if (p.endsWith("/preferences")) return reply({ config: DEFAULT_PREFERENCES, revision: 0 });
    return reply({ conversation_id: convId, state: INITIAL_STATE, state_version: turns.length, turns, next_cursor: null, images: [], draft });
  });
  if (clock) await page.clock.install({ time: NOW });
  await page.goto(url);
  await browserExpect(page.getByRole("region", { name: "Riwayat percakapan" })).toBeVisible();
}

describe("opening shortcuts and image suggestion", () => {
  it("three opening shortcuts; no Explain Chart; no suggestion without an image", async () => {
    await open();
    const welcome = page.locator(".welcome .actions button");
    await browserExpect(welcome).toHaveText(["Guide Me", "Check My Analysis", "Practice"]);
    await browserExpect(page.getByRole("button", { name: "Jelaskan chart ini" })).toHaveCount(0);
  });
  it("after a successful upload the suggestion fills the composer and nothing is sent until Kirim", async () => {
    await open();
    await page.locator('input[type="file"]').setInputFiles({ name: "clear.png", mimeType: "image/png", buffer: PNG });
    const chip = page.getByRole("button", { name: "Jelaskan chart ini" });
    await browserExpect(chip).toBeVisible();
    await chip.click();
    await browserExpect(page.locator("#composer")).toHaveValue("Jelaskan chart ini");
    await browserExpect(page.locator("#composer")).toBeFocused();
    await browserExpect(chip).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(calls.turns).toBe(0);
    expect(calls.market).toBe(0);
  });
});

describe("market card and panels", () => {
  const turn = () => {
    const o = marketOutcome(INITIAL_STATE, payload);
    return { turn_id: crypto.randomUUID(), client_turn_id: crypto.randomUUID(), action: "ASK", user_message: "Gold H1 ada skenario apa?", status: "COMPLETED",
      contexts: [{ source_type: "TEXT_ONLY", context_id: "text-only" }], request: null,
      envelope: { request_id: "r", turn_id: "t", conversation_id: convId, status: "COMPLETED", contexts: [{ source_type: "TEXT_ONLY", context_id: "text-only" }], preferences_revision: 0,
        knowledge_version: "mock", response_schema_version: RESPONSE_SCHEMA_VERSION, content: o.content, annotations: [], market: payload, state: INITIAL_STATE, state_version: 1, error: null } };
  };
  it("the expiry label follows the local clock without any API or provider call (review c3f9c91)", async () => {
    await open(1440, 900, [turn()], true);
    const card = page.locator(".msg.ai .market-card").first();
    await browserExpect(card.getByText("kedaluwarsa")).toHaveCount(0);
    const before = calls.market;
    await page.clock.fastForward(Date.parse(payload.analyses[0].scenario.valid_until!) - NOW + 20_000);
    await browserExpect(card.getByText("kedaluwarsa")).toBeVisible();
    expect(calls.market).toBe(before);
    expect(calls.turns).toBe(0);
  });
  it("the scenario card shows timeframe, time, entry/SL/TP/RR, reasons, invalidation and folded details", async () => {
    await open(1440, 900, [turn()]);
    const s = payload.analyses[0].scenario;
    expect(s.side).toBe("BUY");
    const card = page.locator(".msg.ai .market-card").first();
    await browserExpect(card).toContainText("XAU/USD · 1 jam");
    for (const [k, v] of [["Entry", s.entry!.toFixed(2)], ["SL", s.sl!.toFixed(2)], ["TP", s.tp!.toFixed(2)], ["RR", s.rr!.toFixed(2)]]) await browserExpect(card.locator(".levels")).toContainText(`${k}${v}`);
    await browserExpect(card).toContainText("Data harga: tersedia · Skenario: tersedia (BUY)");
    await browserExpect(card).toContainText("Batal bila:");
    await browserExpect(card).toContainText("berlaku sampai");
    await browserExpect(card.locator("details li").first()).toBeHidden();
    await browserExpect(card.locator(".scenario li")).toHaveCount(0); // technical reasons only in the folded details (D-101)
    await card.getByText("Detail perhitungan").click();
    await browserExpect(card.locator("details li").first()).toBeVisible();
    await browserExpect(card.locator("details")).toContainText(s.reasons[0]);
    await browserExpect(page.getByText("Data market · server")).toBeVisible();
  });
  it("desktop: the Market/Aset aktif panels take their own row and never overlap the widget below (local real-data UAT)", async () => {
    await open(1280, 720);
    const gap = await page.evaluate(() => { const m = document.querySelector(".market-panels")!, next = m.nextElementSibling!;
      return next.getBoundingClientRect().top - m.getBoundingClientRect().bottom; });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.querySelector(".market-panels")!.getBoundingClientRect().height)).toBeGreaterThan(80);
  });
  it("panels load once on open (no polling) and label demo data; mobile has no horizontal scroll", async () => {
    await open(375, 812);
    await page.getByText("Aset aktif", { exact: true }).click();
    await browserExpect(page.getByLabel("Aset aktif").getByText("BTC/USDT")).toBeVisible();
    await browserExpect(page.getByText("tanpa volume terpusat")).toBeVisible();
    await page.getByText("Market", { exact: true }).click();
    await browserExpect(page.getByLabel("Market XAU/USD H1")).toContainText("XAU/USD · 1 jam");
    await page.waitForTimeout(1500);
    expect(calls.market).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(".scratch", "market-mobile.png"), fullPage: true }).catch(() => {});
  });
});
