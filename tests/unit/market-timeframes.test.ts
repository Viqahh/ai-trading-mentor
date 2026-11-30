import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "@/mentor/market/analysis";
import { binance, freshness, getSnapshot, marketConfig, resetMarketMemory, TF_MS, twelveData, type Candle, type MarketDeps, type Quote, type Tf } from "@/mentor/market/data";

// M15/H1/H4/D1 with provider-native candles only (no own aggregation); D1 only where the provider defines the day (Binance UTC).
const NOW = Date.parse("2026-11-30T10:05:30Z");
const series = (tf: Tf, offsetMs = 0, n = 121): Candle[] => {
  const step = TF_MS[tf], formingOpen = Math.floor((NOW - offsetMs) / step) * step + offsetMs;
  return Array.from({ length: n }, (_, i) => { const t = formingOpen - (n - 1 - i) * step, c = 100 + i * 0.5 + Math.sin(i / 3);
    return { t, o: c - 0.3, h: c + 1, l: c - 1.3, c, qv: 1000 + i }; });
};
const quote = (at = NOW - 20_000): Quote => ({ price: 160, price_type: "LAST_TRADE", bid: null, ask: null, mid: null, market_time: new Date(at).toISOString(),
  market_open: null, change_pct_24h: 1, quote_volume_24h: 1e6 });

describe("provider intervals", () => {
  it("Binance asks 15m/1h/4h/1d and Twelve Data 15min/1h/4h (timezone=UTC), one HTTP each", async () => {
    const urls: string[] = [], f = (async (u: string) => { urls.push(u); return new Response(JSON.stringify(u.includes("binance") ? [] : { values: [] })); }) as unknown as typeof fetch;
    const inst = { symbol: "BTC/USDT", venueSymbol: "BTCUSDT" } as never, fx = { symbol: "XAU/USD", venueSymbol: "XAU/USD" } as never;
    for (const tf of ["M15", "H1", "H4", "D1"] as const) await binance(f, "https://data-api.binance.vision").candles(inst, tf);
    for (const tf of ["M15", "H1", "H4"] as const) await twelveData("k", f, "https://api.twelvedata.com").candles(fx, tf);
    expect(urls.map((u) => new URL(u).searchParams.get("interval"))).toEqual(["15m", "1h", "4h", "1d", "15min", "1h", "4h"]);
    expect(urls.slice(4).every((u) => u.includes("timezone=UTC"))).toBe(true);
  });
});

describe("per timeframe: forming bar, freshness, expiry, alignment", () => {
  const deps = (candles: Candle[], tf: Tf, q = quote()): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "k" }, now: () => NOW,
    adapters: { binance: { credits: 2, candles: async () => candles, quote: async () => q }, twelvedata: { credits: 1, candles: async () => candles, quote: async () => ({ ...q, price_type: "PROVIDER_LAST", market_open: true }) } } });
  beforeEach(() => resetMarketMemory());

  it.each(["M15", "H1", "H4", "D1"] as const)("BTC %s: forming bar dropped, last close = boundary, FRESH, scenario valid for 4 bars of that timeframe", async (tf) => {
    const s = await getSnapshot("BTC/USDT", tf, deps(series(tf), tf));
    const step = TF_MS[tf], formingOpen = Math.floor(NOW / step) * step;
    expect(s).toMatchObject({ forming_dropped: true, issues: [], status: "FRESH", last_closed_at: new Date(formingOpen).toISOString() });
    expect(s.candles).toHaveLength(120);
    const a = analyze(s, NOW);
    if (a.scenario.side !== "WAIT") expect(Date.parse(a.scenario.valid_until!)).toBe(formingOpen + 4 * step);
  });
  it("BTC D1 bars are UTC days (Binance default timeZone 0): open at 00:00Z", async () => {
    const s = await getSnapshot("BTC/USDT", "D1", deps(series("D1"), "D1"));
    expect(s.candles.every((c) => new Date(c.t).toISOString().endsWith("T00:00:00.000Z"))).toBe(true);
    expect(s.last_closed_at).toBe("2026-11-30T00:00:00.000Z");
  });
  it("a D1 series whose last closed day ended more than a day ago is not FRESH", () => {
    expect(freshness(series("D1").slice(0, -2), quote(), "D1", NOW).status).toBe("DELAYED");
  });
  it("Twelve Data H4 bars off the 4-hour UTC grid are a data issue (WAIT), never shifted to fit", async () => {
    const s = await getSnapshot("XAU/USD", "H4", deps(series("H4", 3_600_000), "H4"));
    expect(s.issues.some((x) => x.startsWith("waktu candle tidak sejajar timeframe"))).toBe(true);
    expect(analyze(s, NOW).scenario).toMatchObject({ side: "WAIT", code: "DATA" });
  });
  it("Twelve Data daily is refused before any request (day boundary not documented)", async () => {
    const candles = vi.fn(async () => series("D1"));
    const s = await getSnapshot("XAU/USD", "D1", { cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "k" }, adapters: { twelvedata: { credits: 1, candles, quote: async () => quote() } } });
    expect(s.status).toBe("UNSUPPORTED");
    expect(candles).not.toHaveBeenCalled();
  });
  it("candles are cached per timeframe; the quote is shared within its 60 s TTL", async () => {
    const c = vi.fn(async (_i: unknown, tf: Tf) => series(tf)), q = vi.fn(async () => quote());
    const d: MarketDeps = { cfg: marketConfig({ MENTOR_MARKET_ENABLED: "on" }), now: () => NOW, adapters: { binance: { credits: 2, candles: c, quote: q } } };
    for (const tf of ["M15", "H1", "H4", "D1", "H1"] as const) await getSnapshot("BTC/USDT", tf, d);
    expect(c.mock.calls.map((x) => x[1])).toEqual(["M15", "H1", "H4", "D1"]);
    expect(q).toHaveBeenCalledTimes(1);
  });
});

describe("Twelve Data quote age (real smoke: last_quote_at is the open of the last 1-minute bar)", () => {
  const c = series("H1").slice(0, -1);
  const q = (type: Quote["price_type"], ageMs: number): Quote => ({ ...quote(NOW - ageMs), price_type: type, market_open: type === "PROVIDER_LAST" ? true : null });
  it("a cached Twelve Data quote whose minute opened 110 s ago is still fresh; a venue last trade that old is not", () => {
    expect(freshness(c, q("PROVIDER_LAST", 110_000), "H1", NOW).status).toBe("FRESH");
    expect(freshness(c, q("LAST_TRADE", 110_000), "H1", NOW).status).toBe("DELAYED");
    expect(freshness(c, q("PROVIDER_LAST", 125_000), "H1", NOW).status).toBe("DELAYED");
    expect(freshness(c, q("PROVIDER_LAST", -120_000), "H1", NOW).status).toBe("ERROR"); // future time still refused
  });
});
