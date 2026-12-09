import { describe, expect, it } from "vitest";
import { bindNews, braveNews, newsOutcome, routeNews, type NewsPlan } from "@/mentor/news";
import { routeMarket } from "@/mentor/market/chat";
import { INITIAL_STATE } from "@/mentor/contracts/turn";

// D-103 closure: news regressions on fixtures/mocks only (no Brave, no model).
const NOW = Date.parse("2026-12-09T07:00:00Z");
const plan = (q: string) => routeNews(q, { now: NOW }) as Extract<NewsPlan, { query: string }>;
const text = (o: ReturnType<typeof newsOutcome>) => o.content.sections.map((s) => s.text).join(" ");

describe("news routing for the Luna AI closure", () => {
  it.each([
    ["Kenapa gold turun hari ini?", /^Gold XAU 2026-12-09/],
    ["Berita silver terbaru apa?", /^Silver XAG latest news$/],
    ["Ada berita EUR/USD hari ini?", /^EUR\/USD latest news$/],
    ["Berita IHSG hari ini apa?", /^IHSG IDX Composite latest news$/],
    ["Kenapa saham BEI turun?", /^Bursa Efek Indonesia IHSG latest news$/], // was a lesson before D-103
    ["Apa yang ramai diberitakan?", /^financial markets trading news latest news$/],
  ])("%s → news search, never the market path", (q, query) => {
    expect(plan(q).query).toMatch(query);
    expect(routeMarket(q)).toBeNull();
  });
  it("concept questions stay with the tutor (no search)", () => {
    for (const q of ["Apa itu support?", "Kenapa harga bisa turun?", "Bagaimana cara menghitung lot?"]) expect(routeNews(q, { now: NOW })).toBeNull();
  });
});

describe("search failures are told honestly, with no sources and no model call", () => {
  const p = plan("Berita silver terbaru apa?");
  it("timeout and 429 throw from the one Brave call (no retry)", async () => {
    let calls = 0;
    const slow = (async (_u: unknown, init?: RequestInit) => { calls++; return new Promise((_, rej) => init!.signal!.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError")))); }) as unknown as typeof fetch;
    const limited = (async () => { calls++; return new Response("{}", { status: 429 }); }) as unknown as typeof fetch;
    await expect(braveNews("k", limited)(p.query, p.freshness)).rejects.toThrow("Brave Search HTTP 429");
    await expect(braveNews("k", slow)(p.query, p.freshness)).rejects.toThrow(/timeout/i);
    expect(calls).toBe(2);
  }, 10_000);
  it("failed search: plain notice, no sources, not a price claim", () => {
    const o = newsOutcome(INITIAL_STATE, p, { ...bindNews(p, [], false), failed: true }, true);
    expect(text(o)).toMatch(/Pencarian berita sedang gagal/);
    expect(o.content.evidence_refs).toEqual([]);
  });
  it("empty and irrelevant results say so", () => {
    expect(text(newsOutcome(INITIAL_STATE, p, bindNews(p, [], false)))).toMatch(/Tidak ditemukan berita tentang aset ini dalam 72 jam terakhir/);
    const hub = bindNews(p, [{ title: "Silver price live chart", url: "https://example.com/prices/silver", description: "Live silver price.", pageDate: "2026-12-09T06:00:00Z", beforeCandle: false }], false);
    expect(hub.sources.some((s) => s.relevant)).toBe(false);
    expect(text(newsOutcome(INITIAL_STATE, p, hub))).toMatch(/Tidak ditemukan berita/);
  });
});
