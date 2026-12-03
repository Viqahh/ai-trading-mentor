import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activity, analyze } from "../../src/mentor/market/analysis";
import { checkMarketDraft, marketOutcome, marketPayload, type MarketPayload } from "../../src/mentor/market/chat";
import { buildSnapshot, getSnapshot, instrumentOf, marketConfig, resetMarketMemory, validateCandles, type Adapter, type Candle, type MarketDeps, type Quote } from "../../src/mentor/market/data";
import { INITIAL_STATE } from "../../src/mentor/contracts/turn";

// Review of c3f9c91: four blockers. Each block below failed on c3f9c91 and passes after the fix (no network, no provider).
const H = 3_600_000, M = 60_000, T0 = Date.parse("2026-11-30T10:05:00Z"); // Monday
const XAU = instrumentOf("XAU/USD")!;
const f = (i: number) => (i <= 108 ? 2000 + 2 * i : i <= 115 ? 2216 - 4 * (i - 108) : 2188 + (i - 115));
const series = (g: (i: number) => number, end = Date.parse("2026-11-30T10:00:00Z")): Candle[] => Array.from({ length: 120 }, (_, i) => {
  const t = end - (119 - i) * H, c = g(i), o = g(i - 1); return { t, o, c, h: Math.max(o, c) + 1 + (c > o ? 1 : 0), l: Math.min(o, c) - 1 - (c < o ? 1 : 0), qv: 1000 }; });
const quoteAt = (price: number, at: number): Quote => ({ price, price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_time: new Date(at).toISOString(),
  market_open: true, change_pct_24h: null, quote_volume_24h: null });

describe("2. quote / candle cache and freshness", () => {
  beforeEach(() => resetMarketMemory());
  let now = T0;
  const calls = { candles: 0, quote: 0 };
  const adapter = (quoteFails = false): Adapter => ({ credits: 1, candles: async () => { calls.candles++; return series(f); },
    quote: async () => { calls.quote++; if (quoteFails) throw new Error("down"); return quoteAt(f(118), now - 5_000); } });
  const deps = (a: Adapter, db?: unknown): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, adapters: { twelvedata: a }, now: () => now, db: db as never });
  beforeEach(() => { now = T0; calls.candles = 0; calls.quote = 0; });

  it("H1: the quote is refetched after 60 s while the candles stay cached", async () => {
    const a = adapter();
    await getSnapshot("XAU/USD", "H1", deps(a));
    now = T0 + 10 * M;
    await getSnapshot("XAU/USD", "H1", deps(a));
    expect(calls.quote).toBe(2);
    expect(calls.candles).toBe(1);
  });
  it("a shared-cache hit keeps its original expiry (no extension)", async () => {
    const row = { payload: series(f), fetched_at: new Date(T0 - 50 * M).toISOString(), expires_at: new Date(T0 + 10_000).toISOString() };
    let served = 0;
    const db = { rpc: async () => ({ data: "OK", error: null }),
      from: () => ({ select: () => ({ eq: (_k: string, key: string) => ({ gt: () => ({ maybeSingle: async () => ({ data: key.endsWith(":H1") && served++ === 0 ? row : null }) }) }) }),
        upsert: async () => ({}) }) };
    const a = adapter();
    await getSnapshot("XAU/USD", "H1", deps(a, db));
    expect(calls.candles).toBe(0);
    now = T0 + 20_000; // past the row's expires_at, within the old "+30 s" memory extension
    await getSnapshot("XAU/USD", "H1", deps(a, db));
    expect(calls.candles).toBe(1);
  });
  it("missing / future / failed quote is never FRESH and never actionable", () => {
    const c = series(f);
    for (const quote of [null, quoteAt(f(118), T0 + 10 * M), { ...quoteAt(f(118), T0), price: NaN }]) {
      const s = buildSnapshot(XAU, "H1", { candles: c, quote }, T0, T0, false);
      expect(s.status, JSON.stringify(quote)).not.toBe("FRESH");
      expect(analyze(s, T0).scenario.side).toBe("WAIT");
    }
  });
  it("a quote that failed to refresh gives an honest status and WAIT", async () => {
    const s = await getSnapshot("XAU/USD", "H1", deps(adapter(true)));
    expect(s.status).not.toBe("FRESH");
    expect(s.status_reason).toMatch(/[Qq]uote/);
    expect(analyze(s, T0).scenario.side).toBe("WAIT");
  });
  it("a DELAYED quote (older than 60 s) is not used for an actionable scenario", () => {
    const s = buildSnapshot(XAU, "H1", { candles: series(f), quote: quoteAt(f(118), T0 - 3 * M) }, T0, T0, false);
    expect(analyze(s, T0).scenario.side).toBe("WAIT");
  });
});

describe("3. candle gaps and broken data", () => {
  const c = (iso: string) => ({ t: Date.parse(iso), o: 1, h: 2, l: 0.5, c: 1.5 });
  it("M15 Monday 09:00 → 09:30 without 09:15 is a gap (forex and metals)", () => {
    for (const g of ["forex", "metal"] as const)
      expect(validateCandles([c("2026-11-30T09:00:00Z"), c("2026-11-30T09:30:00Z")], "M15", g, T0).issues[0]).toMatch(/^gap/);
  });
  it("an unverified one-hour daily break is a gap", () => {
    expect(validateCandles([c("2026-11-26T21:00:00Z"), c("2026-11-26T23:00:00Z")], "H1", "metal", T0).issues[0]).toMatch(/^gap/);
  });
  // Review 0ac5b4c: no provider/instrument session schedule is verified, so no calendar window is excused.
  it("a candle missing right after the reopen (Sun 22:00 → Mon 00:00, no Sun 23:00) is an unverified gap", () => {
    const v = validateCandles([c("2026-11-29T22:00:00Z"), c("2026-11-30T00:00:00Z")], "H1", "forex", T0);
    expect(v.issues).toHaveLength(1);
    expect(v.issues[0]).toMatch(/^gap 2026-11-29T23:00:00.000Z → 2026-11-30T00:00:00.000Z .*belum terverifikasi/);
  });
  it("session boundary: the weekend itself is not assumed closed (forex and metals, H1 and M15)", () => {
    for (const g of ["forex", "metal"] as const) {
      expect(validateCandles([c("2026-11-27T20:00:00Z"), c("2026-11-29T22:00:00Z")], "H1", g, T0).issues[0]).toMatch(/^gap .*belum terverifikasi/);
      expect(validateCandles([c("2026-11-27T21:45:00Z"), c("2026-11-29T22:00:00Z")], "M15", g, T0).issues[0]).toMatch(/^gap/);
    }
    expect(validateCandles([c("2026-11-27T12:00:00Z"), c("2026-11-29T22:00:00Z")], "H1", "forex", T0).issues[0]).toMatch(/^gap/);
    expect(validateCandles([c("2026-11-29T22:00:00Z"), c("2026-11-29T23:00:00Z"), c("2026-11-30T00:00:00Z")], "H1", "forex", T0).issues).toEqual([]); // contiguous: no issue
  });
  it("a weekend gap inside the window blocks the scenario and the ranking with the reason shown", () => {
    const base = series(f), gapAt = base.findIndex((x) => new Date(x.t).toISOString() === "2026-11-29T23:00:00.000Z");
    const s = buildSnapshot(XAU, "H1", { candles: base.filter((_, i) => i !== gapAt), quote: quoteAt(f(118), T0 - 5_000) }, T0, T0, false);
    expect(s.status_reason).toMatch(/Kualitas data bermasalah/);
    const a = analyze(s, T0);
    expect(a.scenario).toMatchObject({ side: "WAIT" });
    expect(a.scenario.reasons[0]).toMatch(/belum terverifikasi/);
    expect(activity(s, a)).toMatchObject({ move_atr: null, trend_strength: null });
  });
  it("any data issue blocks the scenario and the ranking", () => {
    const bad = series(f).map((x, i) => (i === 60 ? { ...x, t: x.t + 60_000 } : x)); // misaligned candle
    const s = buildSnapshot(XAU, "H1", { candles: bad, quote: quoteAt(f(118), T0 - 5_000) }, T0, T0, false);
    expect(s.issues.length).toBeGreaterThan(0);
    const a = analyze(s, T0);
    expect(a.scenario.side).toBe("WAIT");
    expect(activity(s, a)).toMatchObject({ move_atr: null, trend_strength: null });
  });
});

describe("4. AI explanation: qualitative only, bound to the right instrument", () => {
  let p: MarketPayload;
  beforeEach(async () => {
    resetMarketMemory();
    const now = T0;
    const deps: MarketDeps = { cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, now: () => now,
      adapters: { twelvedata: { credits: 1, candles: async (i) => series(i.symbol === "XAU/USD" ? f : () => 30), quote: async (i) => quoteAt(i.symbol === "XAU/USD" ? f(118) : 30, now - 5_000) } } };
    p = await marketPayload({ kind: "COMPARE", instruments: ["XAU/USD", "XAG/USD"], timeframe: "H1", explain: true }, deps);
  });
  const draft = (text: string, refs: string[]) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [],
    evidence_refs: refs, follow_up: null, sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: refs }] });
  const run = (text: string, refs = p.analyses.map((a) => `market:${a.snapshot_id}`)) => checkMarketDraft(draft(text, refs), p, marketOutcome(INITIAL_STATE, p));
  it("fixture: gold BUY, silver WAIT", () => expect(p.analyses.map((a) => a.scenario.side)).toEqual(["BUY", "WAIT"]));
  it("rejects swapped SL/TP", () => {
    const s = p.analyses[0].scenario;
    expect(run(`Gold: entry ${s.entry!.toFixed(2)}, SL ${s.tp!.toFixed(2)}, TP ${s.sl!.toFixed(2)}.`, [`market:${p.analyses[0].snapshot_id}`]).ok).toBe(false);
  });
  it("rejects an indicator value used as a level", () => {
    expect(run(`Gold: SL bisa di ${p.analyses[0].indicators!.ema50.toFixed(2)} dekat EMA50.`, [`market:${p.analyses[0].snapshot_id}`]).ok).toBe(false);
  });
  it("rejects a side moved to the other instrument in a comparison", () => {
    expect(run("Silver sedang dalam skenario BUY, gold masih menunggu.").ok).toBe(false);
  });
  it("accepts a qualitative explanation bound to the right instrument", () => {
    const r = run("Gold punya skenario beli edukatif karena tren naik dan harga dekat support; silver belum punya skenario yang memenuhi syarat karena trennya belum jelas. Level persisnya ada di kartu.");
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
});

// ---------- 1. market authorization through the real endpoints ----------
const env0 = { ...process.env };
const state = { user: "11111111-1111-4111-8111-111111111111" as string | null, beta: null as null | Record<string, unknown>, permit: null as null | "beta" | "production" | "preview" };
vi.mock("@/mentor/storage/supabase", () => ({ sessionUserId: async () => state.user, authClient: async () => ({}),
  adminDb: () => ({ rpc: async (name: string) => ({ data: name === "mentor_beta_state" ? state.beta : name === "mentor_production_state" ? state.beta : null, error: null }) }) }));
vi.mock("@/mentor/core/rate-limit", () => ({ rateCheck: async () => {}, rateScale: () => 1, trustedIp: () => "127.0.0.1" }));
vi.mock("@/mentor/core/local-live", async (orig) => ({ ...(await orig<object>()), localLive: () => null, previewLive: () => (state.permit === "preview" ? fakePermit("preview") : null) }));
vi.mock("@/mentor/core/beta-live", async (orig) => ({ ...(await orig<object>()), betaLive: () => (state.permit === "beta" ? fakePermit("beta") : null) }));
vi.mock("@/mentor/core/production-live", () => ({ productionLive: () => (state.permit === "production" ? fakePermit("production") : null) }));
const captured: { market?: unknown }[] = [];
vi.mock("@/mentor/service", () => ({ runTurn: async (_db: unknown, _u: unknown, _c: unknown, _b: unknown, deps: { market?: unknown }) => { captured.push(deps); return {}; } }));
function fakePermit(scope: string) { return { scope, access: async () => ({ flows: [], conversationId: null, reason: null }), provider: async () => { throw new Error("no"); } }; }

describe("1. market authorization (panel and chat endpoints)", () => {
  afterEach(() => { process.env = { ...env0 }; captured.length = 0; });
  const setEnv = (e: Record<string, string>) => { process.env = { ...env0, MENTOR_MARKET_ENABLED: "on", MENTOR_TEST_PROVIDER: "", VERCEL_ENV: "", MENTOR_MARKET_MOCK: "", MENTOR_MARKET_LOCAL_REAL: "", MENTOR_MARKET_REPLAY: "", MENTOR_MARKET_ACCOUNT_IDS: "", ...e }; };
  const panel = async (q = "symbol=XAU%2FUSD&tf=H1") => {
    const { GET } = await import("../../src/app/api/mentor/market/route");
    return (await GET(new Request(`http://127.0.0.1:3300/api/mentor/market?${q}`), { params: Promise.resolve({}) })).status;
  };
  it("panel route accepts every timeframe the app offers (real smoke: H4/D1 were refused with 422)", async () => {
    setEnv({ MENTOR_MARKET_MOCK: "1" });
    for (const tf of ["M15", "H1", "H4", "D1"]) expect(await panel(`symbol=BTC%2FUSDT&tf=${tf}`)).toBe(200);
    expect(await panel("symbol=BTC%2FUSDT&tf=W1")).toBe(422);
  });
  const chat = async () => {
    const { POST } = await import("../../src/app/api/mentor/conversations/[id]/turns/route");
    await POST(new Request("http://127.0.0.1:3300/api/mentor/conversations/x/turns", { method: "POST", headers: { "content-type": "application/json", host: "127.0.0.1:3300" },
      body: JSON.stringify({}) }), { params: Promise.resolve({ id: "x" }) });
    return captured.at(-1)?.market ?? null;
  };
  const member = { enabled: true, member: true, consented_at: "2026-11-01T00:00:00Z" };
  it.each([
    ["hosted Production without any permit", { VERCEL_ENV: "production" }, null, null],
    ["hosted Preview without any permit, even with mock asked", { VERCEL_ENV: "preview", MENTOR_MARKET_MOCK: "1" }, null, null],
    ["preview AI permit", { VERCEL_ENV: "preview" }, "preview", member],
    ["beta disabled (kill switch)", { VERCEL_ENV: "production" }, "beta", { ...member, enabled: false }],
    ["beta not a member", { VERCEL_ENV: "production" }, "beta", { ...member, member: false }],
    ["beta without consent", { VERCEL_ENV: "production" }, "beta", { ...member, consented_at: null }],
    ["beta member with consent but not on the internal market list", { VERCEL_ENV: "production", MENTOR_BETA_ACCESS: "on" }, "beta", member],
    ["local without explicit demo", {}, null, null],
    ["hosted with the local real-data switch", { VERCEL_ENV: "preview", MENTOR_MARKET_LOCAL_REAL: "1" }, null, null],
    ["hosted with REPLAY asked", { VERCEL_ENV: "production", MENTOR_MARKET_REPLAY: "tests/fixtures/market/smoke-20261130.json" }, null, null],
  ] as const)("denied: %s", async (_n, e, permit, beta) => {
    setEnv(e as Record<string, string>); state.permit = permit; state.beta = beta as never;
    expect(await panel()).toBe(422);
    expect(await chat()).toBeNull();
  });
  it.each([
    ["internal beta member with consent", { VERCEL_ENV: "production", MENTOR_BETA_ACCESS: "on", MENTOR_MARKET_ACCOUNT_IDS: "x, 11111111-1111-4111-8111-111111111111" }, "beta", member],
    ["local explicit demo", { MENTOR_MARKET_MOCK: "1" }, null, null],
    ["local explicit real-data integration test (no key here: no network)", { MENTOR_MARKET_LOCAL_REAL: "1", TWELVE_DATA_API_KEY: "" }, null, null],
    ["local REPLAY of recorded payloads", { MENTOR_MARKET_REPLAY: "tests/fixtures/market/smoke-20261130.json" }, null, null],
  ] as const)("allowed: %s", async (_n, e, permit, beta) => {
    setEnv(e as Record<string, string>); state.permit = permit; state.beta = beta as never;
    expect(await panel()).toBe(200);
    expect(await chat()).not.toBeNull();
  });
});
