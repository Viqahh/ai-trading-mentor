import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { analyze, RULES } from "@/mentor/market/analysis";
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
const deps = (f: typeof fetch, now = AT): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "k" }, now: () => now,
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
    expect(a.scenario.reasons[0]).toMatch(/candle terakhir hampir tanpa gerak.*ATR14 belum mewakili/);
    expect(a.scenario.reasons[0]).toMatch(/Jendela memuat \d+ candle hampir tanpa gerak/);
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
    expect(a.scenario.reasons.at(-1)).toMatch(/Jendela memuat 3 candle hampir tanpa gerak/);
    expect(JSON.stringify(a.scenario.reasons)).not.toMatch(/ATR14 belum mewakili/);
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
    expect(JSON.stringify(analyze(s, Date.parse(R["twelvedata-eur-quote"].fetched_at) + 1_000).scenario.reasons)).not.toMatch(/hampir tanpa gerak/);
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
