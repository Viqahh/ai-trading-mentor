import { describe, expect, it } from "vitest";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { marketOutcome, marketPayload, routeMarket } from "@/mentor/market/chat";
import { marketConfig, resetMarketMemory, type MarketDeps } from "@/mentor/market/data";

// D-101: short plain market answers on the recorded real payloads (REPLAY, no network), preferences never change a decision.
const deps: MarketDeps = { cfg: marketConfig({ MENTOR_MARKET_ENABLED: "on", MENTOR_MARKET_REPLAY: "tests/fixtures/market/smoke-20261130.json" }) };
const view = async (sym: string) => { resetMarketMemory(); return marketPayload({ kind: "VIEW", instruments: [sym], timeframe: "H1", explain: false }, deps); };
const text = (o: ReturnType<typeof marketOutcome>) => o.content.sections.map((s) => s.text).join(" ");

describe("plain market summary", () => {
  it("EUR/USD and BTC read like the UAT examples, say REPLAY is not now, and carry no indicator values", async () => {
    const eur = text(marketOutcome(INITIAL_STATE, await view("EUR/USD"))), btc = text(marketOutcome(INITIAL_STATE, await view("BTC/USDT")));
    expect(eur).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), EUR/USD H1 cenderung turun, tetapi potensi hasilnya belum sebanding dengan risikonya, jadi belum ada skenario yang memenuhi syarat.");
    expect(btc).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), BTC/USDT H1 cenderung naik, tetapi harga masih terlalu jauh dari area support, jadi belum ada skenario yang memenuhi syarat.");
    for (const t of [eur, btc]) {
      expect(t).not.toMatch(/EMA|ATR|RR|\?|sekarang\b/);
      expect(t.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(3);
    }
  });
  it("gold: low-range hold explained in plain words; price questions lead with price and its time", async () => {
    const p = await view("XAU/USD");
    expect(text(marketOutcome(INITIAL_STATE, p))).toMatch(/XAU\/USD H1 belum punya skenario: beberapa candle terakhir bergerak sangat sempit/);
    const priced = text(marketOutcome(INITIAL_STATE, p, { message: "harga gold berapa?" }));
    expect(priced).toBe("Harga terakhir XAU/USD 3664.67 USD (agregat provider, 2026-11-30 07:20 UTC, rekaman REPLAY). XAU/USD H1 belum punya skenario: beberapa candle terakhir bergerak sangat sempit, jadi volatilitasnya belum bisa diukur dengan andal.");
  });
  it("unavailable data stays explicit (plan refusal, no recording)", async () => {
    expect(text(marketOutcome(INITIAL_STATE, await view("XAG/USD")))).toBe("Di rekaman REPLAY, data XAG/USD H1 belum tersedia: paket provider yang dipakai tidak mencakup instrumen ini (provider meminta paket lebih tinggi).");
    expect(text(marketOutcome(INITIAL_STATE, await view("GBP/USD")))).toBe("Di rekaman REPLAY, data GBP/USD H1 belum tersedia: tidak ada rekaman respons provider untuk instrumen/timeframe ini.");
  });
  it("Aset aktif: top per group in plain words, REPLAY stated, unranked counted", async () => {
    resetMarketMemory();
    const p = await marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, deps);
    expect(text(marketOutcome(INITIAL_STATE, p))).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), dari 7 aset watchlist, BTC/USDT paling aktif di crypto (volume 24 jam 1.13× rata-rata hari sebelumnya); EUR/USD paling banyak bergerak di forex/metals (2.65× ATR dalam 24 jam). 5 aset belum bisa diperingkat; alasannya ada di daftar.");
  });
});

describe("Custom Rules on the deterministic market text", () => {
  it("length/style add detail but never change the payload, numbers or decision; no model involved", async () => {
    const p = await view("EUR/USD"), before = JSON.stringify(p);
    const concise = text(marketOutcome(INITIAL_STATE, p, { prefs: DEFAULT_PREFERENCES }));
    const standard = text(marketOutcome(INITIAL_STATE, p, { prefs: { ...DEFAULT_PREFERENCES, response_length: "standard" } }));
    const technical = text(marketOutcome(INITIAL_STATE, p, { prefs: { ...DEFAULT_PREFERENCES, explanation_style: "technical" } }));
    expect(standard).toBe(`${concise} Hasil dihitung ulang setelah candle H1 berikutnya tutup.`);
    expect(technical).toBe(`${concise} Detail teknis: Setup searah tren ada, tetapi RR 0.58 di bawah minimum 1.5 (entry 1.09145, SL 1.09317, TP 1.09045).`);
    expect(JSON.stringify(p)).toBe(before);
    expect(p.analyses[0].scenario.side).toBe("WAIT");
  });
});

describe("natural routing and follow-ups", () => {
  it("market vs news vs concept; H1 default; follow-ups inherit; explicit choices win", () => {
    expect(routeMarket("Gold lagi gimana sekarang?")).toMatchObject({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1" });
    expect(routeMarket("harga gold berapa?")).toMatchObject({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1" });
    expect(routeMarket("Kenapa gold turun?")).toBeNull(); // news path
    expect(routeMarket("Apa itu ATR?")).toBeNull(); // concept path
    const gold = routeMarket("Gold lagi gimana sekarang?");
    expect(routeMarket("kalau M15?", gold)).toMatchObject({ instruments: ["XAU/USD"], timeframe: "M15" });
    expect(routeMarket("SL TP-nya berapa?", routeMarket("Gold M15 ada skenario?"))).toMatchObject({ instruments: ["XAU/USD"], timeframe: "M15" });
    expect(routeMarket("EUR/USD gimana?", gold)).toMatchObject({ instruments: ["EUR/USD"], timeframe: "H1" });
  });
});
