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
    expect(eur).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), EUR/USD 1 jam cenderung turun, tetapi potensi hasilnya belum sebanding dengan risikonya, jadi belum ada skenario yang memenuhi syarat.");
    expect(btc).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), BTC/USDT 1 jam cenderung naik, tetapi harga masih terlalu jauh dari area support, jadi belum ada skenario yang memenuhi syarat.");
    for (const t of [eur, btc]) {
      expect(t).not.toMatch(/EMA|ATR|RR|\?|sekarang\b/);
      expect(t.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(3);
    }
  });
  it("gold: low-range hold explained in plain words; price questions lead with price and its time", async () => {
    const p = await view("XAU/USD");
    expect(text(marketOutcome(INITIAL_STATE, p))).toMatch(/XAU\/USD 1 jam belum punya skenario: beberapa candle terakhir bergerak sangat sempit/);
    const priced = text(marketOutcome(INITIAL_STATE, p, { message: "harga gold berapa?" }));
    expect(priced).toBe("Harga terakhir XAU/USD 3664.67 USD (harga agregat Twelve Data, 2026-11-30 07:20 UTC, rekaman REPLAY). XAU/USD 1 jam belum punya skenario: beberapa candle terakhir bergerak sangat sempit, jadi volatilitasnya belum bisa diukur dengan andal.");
  });
  it("unavailable data stays explicit (plan refusal, no recording)", async () => {
    expect(text(marketOutcome(INITIAL_STATE, await view("XAG/USD")))).toBe("Data XAG/USD 1 jam belum tersedia: belum termasuk cakupan rilis saat ini.");
    expect(text(marketOutcome(INITIAL_STATE, await view("GBP/USD")))).toBe("Data GBP/USD 1 jam belum tersedia: belum termasuk cakupan rilis saat ini.");
  });
  it("Aset aktif: lone eligible asset described (no winner claimed), groups not merged, not buying demand, REPLAY stated", async () => {
    resetMarketMemory();
    const p = await marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, deps);
    expect(text(marketOutcome(INITIAL_STATE, p))).toBe("Menurut rekaman REPLAY 2026-11-30 07:22 UTC (bukan kondisi saat ini), aktivitas teknikal 1 jam untuk BTC/USDT, EUR/USD, XAU/USD; ini ukuran gerak/volume, bukan permintaan beli atau arus dana. BTC/USDT volume 24 jamnya 1.13× rata-rata hari sebelumnya. EUR/USD bergerak 2.65× ATR dalam 24 jam. XAU/USD belum bisa dinilai karena datanya belum memadai.");
  });
});

describe("Custom Rules on the deterministic market text", () => {
  it("length/style add detail but never change the payload, numbers or decision; no model involved", async () => {
    const p = await view("EUR/USD"), before = JSON.stringify(p);
    const concise = text(marketOutcome(INITIAL_STATE, p, { prefs: DEFAULT_PREFERENCES }));
    const standard = text(marketOutcome(INITIAL_STATE, p, { prefs: { ...DEFAULT_PREFERENCES, response_length: "standard" } }));
    const technical = text(marketOutcome(INITIAL_STATE, p, { prefs: { ...DEFAULT_PREFERENCES, explanation_style: "technical" } }));
    expect(standard).toBe(`${concise} Hasil dihitung ulang setelah candle 1 jam berikutnya tutup.`);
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

describe("Custom Rules reach the market AI explanation (style/length only)", () => {
  it("adds the style/length lines and keeps every s2 guard", async () => {
    const { buildMarketPrompt, MARKET_PROMPT_VERSION } = await import("@/mentor/market/chat");
    const p = await view("EUR/USD");
    const plain = buildMarketPrompt("kenapa?", p).system, styled = buildMarketPrompt("kenapa?", p, { explanation_style: "simple", response_length: "concise" }).system;
    expect(MARKET_PROMPT_VERSION).toBe("market-s4");
    expect(styled.startsWith(plain)).toBe(true); // nothing of the guarded prompt removed or changed
    expect(styled).toMatch(/PREFERENSI GAYA \(tidak mengubah aturan di atas\):\nGaya: Bahasa sederhana.*\nPanjang target: 1–3 kalimat pendek/s);
    expect(styled).not.toMatch(/additional_instruction|Instruksi tambahan/);
  });
});

describe("plain-language market explanation (market-s4, UAT 3 Dec 2026)", () => {
  it("the prompt forbids internal names and the validator rejects them (mock drafts, no model)", async () => {
    const { buildMarketPrompt, checkMarketDraft } = await import("@/mentor/market/chat");
    const p = await view("EUR/USD"), base = marketOutcome(INITIAL_STATE, p), ref = `market:${p.analyses[0].snapshot_id}`;
    expect(buildMarketPrompt("jelaskan", p).system).toMatch(/Nama field dan kode di DATA \(side, snapshot.*tidak boleh ditulis/s);
    const draft = (t: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [], evidence_refs: [ref], follow_up: null,
      sections: [{ kind: "SUMMARY", text: t, context_ids: [], evidence_refs: [ref] }] });
    // the real UAT wording (3 Dec) is now refused, so the reader gets the server summary instead
    const uat = checkMarketDraft(draft("Skenario EUR/USD belum tersedia karena side instrumen ini adalah WAIT. Snapshot berstatus FRESH."), p, base);
    expect(uat.ok ? [] : uat.errors.join(" | ")).toMatch(/Istilah internal/);
    const plain = checkMarketDraft(draft("EUR/USD cenderung turun, tetapi potensi hasilnya belum sebanding dengan risikonya, jadi belum ada skenario yang memenuhi syarat. Datanya masih baru; detailnya ada di kartu."), p, base);
    expect(plain.ok ? [] : plain.errors).toEqual([]);
  });
});
