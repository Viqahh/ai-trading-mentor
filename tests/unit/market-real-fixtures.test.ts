import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { analyze, RULES } from "@/mentor/market/analysis";
import { afterEach, vi } from "vitest";
import { marketPayload } from "@/mentor/market/chat";
import { binance, getSnapshot, marketConfig, resetMarketMemory, twelveData, type MarketDeps } from "@/mentor/market/data";

// Real payloads from the owner-approved local smoke (2026-11-30, Twelve Data Basic + Binance public), replayed offline.
type Rec = { path: string; fetched_at: string; status: number; body: unknown };
const R = (JSON.parse(readFileSync("tests/fixtures/market/smoke-20261130.json", "utf8")) as { responses: Record<string, Rec> }).responses;
const replay = (...names: string[]) => (async (url: string | URL | Request) => {
  const u = String(url), rec = names.map((n) => R[n]).find((r) => u.endsWith(r.path) || u.includes(r.path.split("?")[0]) && u.includes(r.path.split("?")[1].split("&")[0]));
  if (!rec) throw new Error(`unexpected request ${u}`);
  return new Response(JSON.stringify(rec.body), { status: rec.status, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const AT = Date.parse(R["twelvedata-xau-quote"].fetched_at) + 1_000;
const deps = (f: typeof fetch, now = AT): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on", MENTOR_MARKET_SCOPE: "all" }), twelveKey: "k" }, now: () => now,
  adapters: { twelvedata: twelveData("k", f), binance: binance(f) } });
beforeEach(() => resetMarketMemory());

describe("Twelve Data real payloads", () => {
  it("XAU/USD H1: open-time UTC bars, forming bar dropped, weekend sent as bars (no gap), quote = last minute candle", async () => {
    const s = await getSnapshot("XAU/USD", "H1", deps(replay("twelvedata-xau-h1", "twelvedata-xau-quote")));
    expect(s.forming_dropped).toBe(true);
    expect(s.candles).toHaveLength(120);
    expect(new Date(s.candles[0].t).toISOString()).toBe("2026-11-25T07:00:00.000Z");
    expect(s.last_closed_at).toBe("2026-11-30T07:00:00.000Z");
    expect(s.issues).toEqual([]);
    expect(s.quote).toMatchObject({ price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_open: true, market_time: "2026-11-30T07:20:00.000Z" });
    expect(s.status).toBe("FRESH");
  });

  it("gold weekend filler bars are kept, flagged idle, and block levels while they sit in the ATR14 window", async () => {
    const s = await getSnapshot("XAU/USD", "H1", deps(replay("twelvedata-xau-h1", "twelvedata-xau-quote")));
    const a = analyze(s, AT);
    expect(s.candles).toHaveLength(120); // nothing dropped
    expect(a.scenario.side).toBe("WAIT");
    const why = a.scenario.reasons[0];
    expect(why).toMatch(/dari 15 candle terakhir berentang rendah.*skenario ditahan/);
    expect(why).toMatch(/Jendela memuat \d+ candle berentang rendah \(di bawah 5% rentang median; heuristik konservatif, penyebabnya belum diverifikasi\)/);
    expect(why).toMatch(/tetap di seri dan ikut dihitung di EMA dan ATR14 \(Wilder\)/);
    expect(why).not.toMatch(/tidak dipakai .*ATR14|filler|market tutup/); // never claims exclusion from ATR or a verified closure
  });

  it("before the weekend (all bars active) the same real series is analysed normally, swings never on idle bars", () => {
    const xau = (R["twelvedata-xau-h1"].body as { values: Record<string, string>[] }).values.map((v) => ({ t: Date.parse(`${v.datetime.replace(" ", "T")}Z`), o: +v.open, h: +v.high, l: +v.low, c: +v.close }));
    const cut = xau.filter((c) => c.t <= Date.parse("2026-11-27T18:00:00Z")), last = cut.at(-1)!, now = last.t + 3_600_000 + 30_000;
    expect(cut.length).toBeGreaterThanOrEqual(RULES.minCandles);
    const a = analyze({ snapshot_id: "mkt_x", instrument: "XAU/USD", group: "metal", provider: "twelvedata", venue: "Twelve Data (agregat)", currency: "USD", digits: 2,
      timeframe: "H1", candles: cut, forming_dropped: true, last_closed_at: new Date(last.t + 3_600_000).toISOString(),
      quote: { price: last.c, price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_time: new Date(now - 20_000).toISOString(), market_open: true, change_pct_24h: null, quote_volume_24h: null },
      fetched_at: new Date(now).toISOString(), status: "FRESH", status_reason: "", issues: [], mock: false }, now);
    expect(a.indicators).not.toBeNull(); // the ATR14 window is active, so the rules run
    // Thu 26 Nov 20:00–22:00 UTC (US holiday, near-flat in the payload) is disclosed, not dropped and not used for levels
    expect(a.scenario.reasons.at(-1)).toMatch(/Jendela memuat 3 candle berentang rendah/);
    expect(JSON.stringify(a.scenario.reasons)).not.toMatch(/skenario ditahan/);
  });

  it("XAG/USD plan refusal (HTTP 404 + upgrade message) is UNSUPPORTED with no price or candle", async () => {
    const s = await getSnapshot("XAG/USD", "H1", deps(replay("twelvedata-xag-h1-plan", "twelvedata-xag-quote-plan")));
    expect(s).toMatchObject({ status: "UNSUPPORTED", candles: [], quote: null });
    expect(s.status_reason).toMatch(/Paket provider/);
    expect(analyze(s, AT).scenario.side).toBe("WAIT");
  });

  it("EUR/USD: continuous weekend bars with real ranges are not idle; no bid/ask invented", async () => {
    const s = await getSnapshot("EUR/USD", "H1", deps(replay("twelvedata-eur-h1", "twelvedata-eur-quote"), Date.parse(R["twelvedata-eur-quote"].fetched_at) + 1_000));
    expect(s.issues).toEqual([]);
    expect(s.status).toBe("FRESH");
    expect(s.quote).toMatchObject({ price: 1.09188, bid: null, ask: null });
    expect(JSON.stringify(analyze(s, Date.parse(R["twelvedata-eur-quote"].fetched_at) + 1_000).scenario.reasons)).not.toMatch(/berentang rendah/);
  });
});

describe("Binance real payloads", () => {
  it("BTC/USDT H1: last trade with venue bid/ask, mid only from both, quote volume per candle, forming bar dropped", async () => {
    const now = Date.parse(R["binance-btc-24hr"].fetched_at) + 1_000;
    const s = await getSnapshot("BTC/USDT", "H1", deps(replay("binance-btc-h1", "binance-btc-24hr"), now));
    expect(s.forming_dropped).toBe(true);
    expect(s.candles).toHaveLength(120);
    expect(s.issues).toEqual([]);
    expect(s.quote).toMatchObject({ price: 59917.03, price_type: "LAST_TRADE", bid: 59916.87, ask: 59916.88, market_open: null });
    expect(s.quote!.mid).toBeCloseTo(59916.875, 6);
    expect(s.candles[0].qv).toBeGreaterThan(0);
    expect(s.status).toBe("FRESH");
  });
});

describe("REPLAY of the recorded payloads (local only, original timestamps)", () => {
  const FILE = "tests/fixtures/market/smoke-20261130.json";
  afterEach(() => vi.unstubAllGlobals());
  it("is never enabled on Vercel nor for files outside the fixture folder, and switches the demo off", () => {
    expect(marketConfig({ MENTOR_MARKET_REPLAY: FILE }).replay).toBe(FILE);
    expect(marketConfig({ MENTOR_MARKET_REPLAY: FILE, VERCEL_ENV: "preview" }).replay).toBeNull();
    expect(marketConfig({ MENTOR_MARKET_REPLAY: "/etc/passwd" }).replay).toBeNull();
    expect(marketConfig({ MENTOR_MARKET_REPLAY: "tests/fixtures/market/../../.env.local" }).replay).toBeNull();
    expect(marketConfig({ MENTOR_MARKET_REPLAY: FILE, MENTOR_MARKET_MOCK: "1" }).mock).toBe(false);
  });
  it("chat, Market panel and Aset aktif agree on gold: same snapshot, rules, status and reason; labelled REPLAY; no network", async () => {
    vi.stubGlobal("fetch", () => { throw new Error("network forbidden in replay"); });
    const deps: MarketDeps = { cfg: marketConfig({ MENTOR_MARKET_ENABLED: "on", MENTOR_MARKET_REPLAY: FILE, MENTOR_MARKET_SCOPE: "all" }), now: () => Date.parse("2026-12-01T00:00:00Z") };
    const chat = (await marketPayload({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1", explain: false }, deps)).analyses[0];
    resetMarketMemory();
    const panel = (await marketPayload({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1", explain: false }, deps)).analyses[0];
    const active = (await marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, deps)).active!;
    const gold = active.fx_metal.find((x) => x.instrument === "XAU/USD")!;
    expect(chat).toEqual(panel);
    expect(chat).toMatchObject({ rules: "mkt-rules-2", status: "FRESH", replay: R["twelvedata-xau-quote"].fetched_at, mock: false, last_closed_at: "2026-11-30T07:00:00.000Z" });
    expect(chat.quote!.market_time).toBe("2026-11-30T07:20:00.000Z"); // original provider time kept
    expect(chat.scenario.side).toBe("WAIT");
    expect(gold).toMatchObject({ snapshot_id: chat.snapshot_id, rules: chat.rules, status: chat.status, replay: chat.replay, move_atr: null });
    expect(gold.note).toBe(`Tidak diperingkat: ${chat.scenario.reasons[0]}`);
    const by = Object.fromEntries([...active.fx_metal, ...active.crypto].map((x) => [x.instrument, x]));
    expect(by["XAG/USD"]).toMatchObject({ status: "UNSUPPORTED" });
    expect(by["XAG/USD"].note).toMatch(/Paket provider/);
    for (const s of ["GBP/USD", "USD/JPY", "ETH/USDT"]) expect(by[s].note).toMatch(/REPLAY: tidak ada rekaman/);
    expect(by["EUR/USD"].status).toBe("FRESH");
    expect(by["BTC/USDT"]).toMatchObject({ status: "FRESH", replay: expect.stringMatching(/^2026-11-30T07:22/) });
  });
});
