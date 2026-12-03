import { beforeEach, describe, expect, it, vi } from "vitest";
import { marketPayload } from "@/mentor/market/chat";
import { marketConfig, RELEASE_SCOPE, resetMarketMemory, type Adapter, type MarketDeps } from "@/mentor/market/data";

// Release scope: one server config for chat, Market panel and Aset aktif; out of scope = "belum tersedia", zero requests.
const spy = (): Adapter => ({ credits: 1, candles: vi.fn(async () => { throw new Error("no network"); }), quote: vi.fn(async () => { throw new Error("no network"); }) });
let td: Adapter, bn: Adapter;
const deps = (env: Record<string, string> = {}): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on", ...env }), twelveKey: "k" }, adapters: { twelvedata: td, binance: bn } });
const calls = () => [td, bn].flatMap((a) => [(a.candles as ReturnType<typeof vi.fn>).mock.calls.length, (a.quote as ReturnType<typeof vi.fn>).mock.calls.length]).reduce((x, y) => x + y, 0);
beforeEach(() => { resetMarketMemory(); td = spy(); bn = spy(); });

describe("market scope", () => {
  it("defaults to the release scope; MENTOR_MARKET_SCOPE narrows or widens explicitly; junk never widens it", () => {
    expect(RELEASE_SCOPE).toEqual(["XAU/USD:M15", "XAU/USD:H1", "XAU/USD:H4", "EUR/USD:M15", "EUR/USD:H1", "EUR/USD:H4", "BTC/USDT:M15", "BTC/USDT:H1", "BTC/USDT:H4", "BTC/USDT:D1"]);
    expect(marketConfig({}).scope).toEqual(RELEASE_SCOPE);
    expect(marketConfig({ MENTOR_MARKET_SCOPE: "OIL:H1, XAU/USD:D1, BTC/USDT:W1" }).scope).toEqual(RELEASE_SCOPE); // Twelve Data daily is not supported
    expect(marketConfig({ MENTOR_MARKET_SCOPE: "xau/usd:h1" }).scope).toEqual(["XAU/USD:H1"]);
    expect(marketConfig({ MENTOR_MARKET_SCOPE: "all" }).scope).toHaveLength(5 * 3 + 2 * 4); // Twelve Data: M15/H1/H4; Binance: + D1
  });
  it.each([["XAG/USD", "H1"], ["GBP/USD", "H4"], ["ETH/USDT", "D1"], ["XAU/USD", "D1"], ["EUR/USD", "D1"]] as const)(
    "%s %s (chat or panel) is UNSUPPORTED without any cache read or provider request", async (sym, tf) => {
      const a = (await marketPayload({ kind: "VIEW", instruments: [sym], timeframe: tf, explain: false }, deps())).analyses[0];
      expect(a).toMatchObject({ status: "UNSUPPORTED", quote: null, scenario: { side: "WAIT" } });
      expect(a.status_reason).toMatch(tf === "D1" && sym !== "ETH/USDT" ? /^Timeframe harian untuk .* belum didukung: batas hari candle harian dari provider belum terdokumentasi\. Pilihan: 15 menit, 1 jam, 4 jam\.$/ : /^Belum termasuk cakupan rilis saat ini\.$/);
      expect(calls()).toBe(0);
    });
  it("Aset aktif asks only the in-scope H1 instruments (2 Twelve Data + 1 Binance snapshots)", async () => {
    const p = await marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, deps());
    expect([...p.active!.crypto, ...p.active!.fx_metal].map((x) => x.instrument).sort()).toEqual(["BTC/USDT", "EUR/USD", "XAU/USD"]);
    expect((td.candles as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0].symbol).sort()).toEqual(["EUR/USD", "XAU/USD"]);
    expect((bn.candles as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0].symbol)).toEqual(["BTC/USDT"]);
  });
});

describe("clarification offers only served assets", () => {
  it("BTC is not offered when the server scope excludes it (UAT 3 Dec 2026)", async () => {
    const p = await marketPayload({ kind: "CLARIFY", instruments: ["XAU/USD", "EUR/USD", "BTC/USDT"], timeframe: "H1", explain: false },
      deps({ MENTOR_MARKET_SCOPE: "XAU/USD:H1,EUR/USD:M15" }));
    expect(p.request.instruments).toEqual(["XAU/USD", "EUR/USD"]);
    expect(calls()).toBe(0);
  });
});
