import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTurn } from "@/mentor/service";
import { INITIAL_STATE, type Envelope } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";
import { marketConfig, resetMarketMemory, type Candle, type MarketDeps } from "@/mentor/market/data";
import type { Provider } from "@/mentor/providers/gemini";

// D-99 service boundary with a URL-routed fake PostgREST (no network, no real provider).
const owner = crypto.randomUUID(), conversation = crypto.randomUUID(), H = 3_600_000, NOW = Date.parse("2026-11-30T10:05:00Z");
const f = (i: number) => (i <= 108 ? 2000 + 2 * i : i <= 115 ? 2216 - 4 * (i - 108) : 2188 + (i - 115));
const candles: Candle[] = Array.from({ length: 120 }, (_, i) => { const t = Date.parse("2026-11-30T10:00:00Z") - (119 - i) * H, c = f(i), o = f(i - 1);
  return { t, o, c, h: Math.max(o, c) + 1 + (c > o ? 1 : 0), l: Math.min(o, c) - 1 - (c < o ? 1 : 0) }; });

let prior: Envelope | null, finished: { p_envelope: Envelope; p_status: string } | null, adapterCalls: number;
function fakeDb() {
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url), json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
    if (u.includes("/mentor_conversations")) return json({ id: conversation, state: INITIAL_STATE, state_version: 1 });
    if (u.includes("/mentor_turns") && u.includes("client_turn_id=eq.")) return json(null);
    if (u.includes("/mentor_turns") && u.includes("client_turn_id=neq.")) return json(prior ? { status: "COMPLETED", envelope: prior } : null);
    if (u.includes("/rpc/mentor_claim_turn")) {
      const b = JSON.parse(String(init!.body));
      return json({ outcome: "CLAIMED", state: INITIAL_STATE, turn: { id: crypto.randomUUID(), action: b.p_action, user_message: b.p_message, preferences_revision: 0,
        attempt_token: crypto.randomUUID(), attempt_count: 1, envelope: null, context_refs: b.p_context_refs, prompt_version: b.p_prompt_version } });
    }
    if (u.includes("/rpc/mentor_finish_turn")) { finished = JSON.parse(String(init!.body)); return json({ outcome: "OK", state_version: 2 }); }
    return json([]);
  });
  return createClient("http://127.0.0.1:54321", "test-service-key", { global: { fetch }, auth: { persistSession: false } });
}
const market = (): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, now: () => NOW,
  adapters: { twelvedata: { credits: 1, candles: async () => { adapterCalls++; return candles; },
    quote: async () => ({ price: f(118), price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_time: new Date(NOW - 30_000).toISOString(),
      market_open: true, change_pct_24h: null, quote_volume_24h: null }) } } });
const ask = (message: string) => ({ client_turn_id: crypto.randomUUID(), action: "ASK", message, contexts: [{ source_type: "TEXT_ONLY" }], expected_state_version: 1, preferences_revision: 0 });
const draftWith = (text: string, ref: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [],
  evidence_refs: [ref], follow_up: null, sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: [ref] }] });

beforeEach(() => { prior = null; finished = null; adapterCalls = 0; resetMarketMemory(); });
const deps = (provider: Provider | null, m: MarketDeps | null = market()) => ({ provider, cfg: loadConfig({}), requestId: crypto.randomUUID(), market: m, now: () => NOW, log: () => {} });

describe("market turns in runTurn", () => {
  it("price + scenario without any model call; card bound to the snapshot", async () => {
    const provider = vi.fn<Provider>();
    const env = await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(provider));
    expect(provider).not.toHaveBeenCalled();
    expect(env.status).toBe("COMPLETED");
    expect(env.market!.analyses[0]).toMatchObject({ instrument: "XAU/USD", timeframe: "H1", scenario: { side: "BUY" } });
    expect(env.content!.evidence_refs).toEqual([`market:${env.market!.analyses[0].snapshot_id}`]);
    expect(finished!.p_envelope.market!.analyses[0].snapshot_id).toBe(env.market!.analyses[0].snapshot_id);
  });

  it("follow-up “SL TP-nya berapa dan kenapa?” inherits gold H1, calls the model once, and a wrong number falls back to server text", async () => {
    prior = (await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(null))) as Envelope;
    const ref = `market:${prior.market!.analyses[0].snapshot_id}`, sl = prior.market!.analyses[0].scenario.sl!;
    const lying = vi.fn<Provider>(async () => ({ text: draftWith(`SL sebaiknya ${(sl - 9).toFixed(2)}.`, ref), inputTokens: 1, outputTokens: 1 }));
    const env = await runTurn(fakeDb(), owner, conversation, ask("SL TP-nya berapa dan kenapa?"), deps(lying));
    expect(lying).toHaveBeenCalled();
    expect(env.market!.request).toMatchObject({ instruments: ["XAU/USD"], timeframe: "H1", explain: true });
    expect(env.content!.uncertainties[0]).toMatch(/tidak lolos pemeriksaan/);
    expect(JSON.stringify(env.content!.sections)).not.toContain((sl - 9).toFixed(2));

    const honest = vi.fn<Provider>(async () => ({ text: draftWith("SL ada di bawah support swing dengan buffer ATR14; levelnya di kartu.", ref), inputTokens: 1, outputTokens: 1 }));
    const ok = await runTurn(fakeDb(), owner, conversation, ask("SL TP-nya berapa dan kenapa?"), deps(honest));
    expect(ok.content!.sections.some((s) => s.kind === "INTERPRETATION" && s.text.includes("buffer ATR14"))).toBe(true);
    expect(ok.content!.sections[0].text).toMatch(/entry, SL, dan TP ada di kartu/); // plain server summary first (D-101)
    expect(ok.market!.analyses[0].scenario.sl).toBe(sl); // numbers: the server card only
    expect(ok.prompt_versions?.market).toBe("market-s4");
  });

  it("explicit timeframe change wins over the inherited one", async () => {
    prior = (await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(null))) as Envelope;
    const env = await runTurn(fakeDb(), owner, conversation, ask("kalau M15?"), deps(null));
    expect(env.market!.request).toMatchObject({ instruments: ["XAU/USD"], timeframe: "M15" });
  });

  it("concept questions and a disabled feature never touch the market provider", async () => {
    const tutor = vi.fn<Provider>(async () => ({ text: draftWith("ATR mengukur rata-rata rentang harga.", "x"), inputTokens: 1, outputTokens: 1 }));
    await runTurn(fakeDb(), owner, conversation, ask("Apa itu ATR?"), deps(tutor)).catch(() => {});
    expect(tutor).toHaveBeenCalled();
    await runTurn(fakeDb(), owner, conversation, ask("Silver sekarang bagaimana?"), deps(tutor, null)).catch(() => {});
    expect(adapterCalls).toBe(0);
    expect(finished?.p_envelope?.market).toBeUndefined();
  });
});

// ---------- D-102: natural questions through runTurn (service boundary), four timeframes, no model call ----------
import { routeNews } from "@/mentor/news";
import { TF_MS, type Tf } from "@/mentor/market/data";
const bar = (tf: Tf) => { const step = TF_MS[tf], open = Math.floor(NOW / step) * step;
  return Array.from({ length: 121 }, (_, i) => { const t = open - (120 - i) * step, c = 100 + i * 0.5 + Math.sin(i / 3); return { t, o: c - 0.3, h: c + 1, l: c - 1.3, c, qv: 1000 + i }; }); };
const calls: string[] = [];
const multi = (): MarketDeps => {
  const q = (type: "LAST_TRADE" | "PROVIDER_LAST") => async () => ({ price: 159.5, price_type: type, bid: null, ask: null, mid: null, market_time: new Date(NOW - 20_000).toISOString(),
    market_open: type === "PROVIDER_LAST" ? true : null, change_pct_24h: null, quote_volume_24h: null });
  return { cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, now: () => NOW, adapters: {
    twelvedata: { credits: 1, candles: async (i, tf) => { calls.push(`td:${i.symbol}:${tf}`); return bar(tf); }, quote: q("PROVIDER_LAST") },
    binance: { credits: 2, candles: async (i, tf) => { calls.push(`bn:${i.symbol}:${tf}`); return bar(tf); }, quote: q("LAST_TRADE") } } };
};
const turn = async (m: string, provider: Provider | null = null) => { resetMarketMemory(); const e = (await runTurn(fakeDb(), owner, conversation, ask(m), deps(provider, multi()))) as Envelope; prior = e; return e; };
const said = (e: Envelope) => e.content!.sections.map((s) => s.text).join(" ");

describe("natural market chat through runTurn", () => {
  beforeEach(() => { calls.length = 0; });
  it.each([
    ["Gold lagi gimana sekarang?", "XAU/USD", "H1", /^XAU\/USD 1 jam /],
    ["Gold 4 jam gimana?", "XAU/USD", "H4", /^XAU\/USD 4 jam /],
    ["Analisis harian BTC", "BTC/USDT", "D1", /^BTC\/USDT harian /],
    ["EUR/USD 15 menit", "EUR/USD", "M15", /^EUR\/USD 15 menit /],
    ["Entry SL TP gold?", "XAU/USD", "H1", /^XAU\/USD 1 jam /],
  ])("%s → %s %s, plain summary, no model", async (m, sym, tf, start) => {
    const model = vi.fn<Provider>();
    const e = await turn(m, model);
    expect(e.market!.request).toMatchObject({ kind: "VIEW", instruments: [sym], timeframe: tf });
    expect(e.market!.analyses[0]).toMatchObject({ instrument: sym, timeframe: tf });
    expect(said(e)).toMatch(start);
    expect(said(e)).not.toMatch(/EMA|ATR14|\?$/);
    expect(model).not.toHaveBeenCalled();
    expect(calls).toEqual([`${sym === "BTC/USDT" ? "bn" : "td"}:${sym}:${tf}`]);
  });
  it("“Kalau harian?” keeps the instrument and switches to daily; gold daily is explained with the choices, no request", async () => {
    await turn("Gold 4 jam gimana?");
    calls.length = 0;
    const e = await turn("Kalau harian?");
    expect(e.market!.request).toMatchObject({ instruments: ["XAU/USD"], timeframe: "D1" });
    expect(said(e)).toBe("Data XAU/USD harian belum tersedia: timeframe harian untuk XAU/USD belum didukung: batas hari candle harian dari provider belum terdokumentasi. Pilihan: 15 menit, 1 jam, 4 jam.");
    expect(calls).toEqual([]);
    await turn("Analisis harian BTC");
    expect((await turn("kalau 4 jam?")).market!.request).toMatchObject({ instruments: ["BTC/USDT"], timeframe: "H4" }); // explicit choice wins
  });
  it("“Harga BTC berapa?” answers price, price type, source and time first", async () => {
    expect(said(await turn("Harga BTC berapa?"))).toMatch(/^Harga terakhir BTC\/USDT 159\.50 USDT \(transaksi terakhir Binance Spot, 2026-11-30 10:04 UTC\)\. /);
  });
  it("“Bandingkan gold dan BTC” gives each one on the relevant timeframe", async () => {
    await turn("Gold 4 jam gimana?");
    const e = await turn("Bandingkan gold dan BTC");
    expect(e.market!.analyses.map((a) => `${a.instrument}:${a.timeframe}`)).toEqual(["XAU/USD:H4", "BTC/USDT:H4"]);
    expect(e.content!.sections).toHaveLength(2);
  });
  it("an unoffered interval is explained with choices, never replaced", async () => {
    const e = await turn("Gold 30 menit gimana?");
    expect(e.market!.request).toMatchObject({ kind: "UNSUPPORTED", badTf: "30 menit" });
    expect(said(e)).toBe("Interval 30 menit belum didukung. Pilihan untuk XAU/USD: 15 menit, 1 jam, 4 jam.");
    expect(calls).toEqual([]);
  });
  it.each(["market apa yang lagi high demand?", "pair apa yang ramai?", "aset paling aktif sekarang?"])("“%s” → H1 activity of the release assets only", async (m) => {
    const e = await turn(m);
    expect(e.market!.request.kind).toBe("ACTIVE");
    expect(calls.sort()).toEqual(["bn:BTC/USDT:H1", "td:EUR/USD:H1", "td:XAU/USD:H1"]);
    expect(said(e)).toMatch(/^Aktivitas teknikal 1 jam untuk .*; ini ukuran gerak\/volume, bukan permintaan beli atau arus dana\./);
    expect(said(e)).not.toMatch(/paling diminati|arus dana masuk|pasti naik/);
  });
  it("after several assets, “SL TP-nya?” asks which one; the answer “gold” continues", async () => {
    await turn("aset paling aktif sekarang?");
    calls.length = 0;
    const c = await turn("SL TP-nya?");
    expect(c.market!.request.kind).toBe("CLARIFY");
    expect(said(c)).toBe('Untuk aset yang mana: XAU/USD, EUR/USD, BTC/USDT? Sebutkan satu, misalnya "XAU/USD".');
    expect(calls).toEqual([]);
    expect((await turn("gold")).market!.request).toMatchObject({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1" });
  });
  it("concept and news questions never take the market path", async () => {
    for (const m of ["Apa itu ATR?", "Kenapa gold turun?", "Apa yang ramai diberitakan?"]) {
      prior = null;
      await runTurn(fakeDb(), owner, conversation, ask(m), deps(vi.fn<Provider>(async () => ({ text: draftWith("Penjelasan singkat.", "x"), inputTokens: 1, outputTokens: 1 })), multi())).catch(() => {});
      expect(finished?.p_envelope?.market).toBeUndefined();
    }
    expect(calls).toEqual([]);
    expect(routeNews("Kenapa gold turun?")).not.toBeNull();
    expect(routeNews("Apa yang ramai diberitakan?")).not.toBeNull();
  });
});

describe("D-103 external accounts: market data is internal-only", () => {
  const restricted = (provider: Provider | null) => ({ ...deps(provider, null), marketRestricted: true });
  it("a market question gets the plain internal-only answer, with no model and no provider data", async () => {
    const model = vi.fn<Provider>();
    prior = null; calls.length = 0;
    const e = (await runTurn(fakeDb(), owner, conversation, ask("Gold lagi gimana sekarang?"), restricted(model))) as Envelope;
    expect(model).not.toHaveBeenCalled();
    expect(e.market!.request).toMatchObject({ kind: "UNSUPPORTED", asked: "INTERNAL_ONLY" });
    expect(e.market!.analyses).toEqual([]);
    expect(e.content!.sections[0].text).toMatch(/^Data market \(harga, skenario, dan aset aktif\) saat ini hanya tersedia untuk akun internal Luna AI/);
    expect(calls).toEqual([]);
  });
  it("concept questions still reach the tutor", async () => {
    const tutor = vi.fn<Provider>(async () => ({ text: draftWith("ATR mengukur rata-rata rentang harga.", "x"), inputTokens: 1, outputTokens: 1 }));
    prior = null;
    await runTurn(fakeDb(), owner, conversation, ask("Apa itu ATR?"), restricted(tutor)).catch(() => {});
    expect(tutor).toHaveBeenCalled();
  });
});
