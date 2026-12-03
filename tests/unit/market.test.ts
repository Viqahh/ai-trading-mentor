import { beforeEach, describe, expect, it } from "vitest";
import { activity, analyze, atr, cancelIfInvalid, ema, geometryOk, rankActivity, roundTo, rrOf, RULES, swings } from "../../src/mentor/market/analysis";
import { checkMarketDraft, marketOutcome, marketPayload, routeMarket, type MarketPayload } from "../../src/mentor/market/chat";
import { binance, buildSnapshot, getSnapshot, instrumentOf, marketConfig, ProviderHttpError, resetMarketMemory, twelveData, validateCandles, type Adapter, type Candle, type MarketDeps } from "../../src/mentor/market/data";
import { INITIAL_STATE } from "../../src/mentor/contracts/turn";
import { routeNews, checkNewsDraft, bindNews, newsOutcome, braveNews } from "../../src/mentor/news";

// D-99: no real provider is called anywhere in this file (fetch is a stub; adapters are fakes).
const H = 3_600_000, NOW = Date.parse("2026-11-30T10:05:00Z"); // Monday
const XAU = instrumentOf("XAU/USD")!, BTC = instrumentOf("BTC/USDT")!;
const quote = (price: number, at = NOW - 30_000, open: boolean | null = true) => ({ price, price_type: "PROVIDER_LAST" as const, bid: null, ask: null, mid: null,
  market_time: new Date(at).toISOString(), market_open: open, change_pct_24h: null, quote_volume_24h: null });
/** n hourly closed candles ending at the 10:00 open (forming, dropped), closes from f(i). */
const series = (n: number, f: (i: number) => number, end = Date.parse("2026-11-30T10:00:00Z")): Candle[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = end - (n - i) * H, c = f(i), o = f(i - 1);
    return { t, o, c, h: Math.max(o, c) + 1 + (c > o ? 1 : 0), l: Math.min(o, c) - 1 - (c < o ? 1 : 0), qv: 1000 }; }); // longer wick in the move's direction
// Uptrend to a swing high (i=108), pullback to a swing low (i=115), small rebound; i=119 is the forming candle.
const upPullback = (i: number) => (i <= 108 ? 2000 + 2 * i : i <= 115 ? 2216 - 4 * (i - 108) : 2188 + (i - 115));

describe("candle validation and freshness", () => {
  it("drops the forming candle, keeps closed ones in order", () => {
    const v = validateCandles(series(10, (i) => 100 + i), "H1", "metal", NOW);
    expect(v.forming_dropped).toBe(true);
    expect(v.candles).toHaveLength(10);
    expect(v.candles.at(-1)!.t).toBe(Date.parse("2026-11-30T09:00:00Z"));
  });
  it("reports duplicates, bad OHLC, misaligned time, future time and gaps", () => {
    const c = series(10, (i) => 100 + i);
    const bad = [...c.slice(0, 3), c[2], { ...c[4], h: c[4].l - 5 }, { ...c[5], t: c[5].t + 60_000 }, ...c.slice(7), { ...c[0], t: Date.parse("2026-11-30T12:00:00Z") }];
    const v = validateCandles(bad, "H1", "crypto", NOW);
    expect(v.issues.join("|")).toMatch(/duplikat/);
    expect(v.issues.join("|")).toMatch(/OHLC tidak valid/);
    expect(v.issues.join("|")).toMatch(/tidak sejajar/);
    expect(v.issues.join("|")).toMatch(/masa depan/);
    expect(v.issues.join("|")).toMatch(/^.*gap /);
  });
  it("no session schedule is verified: weekend, reopen and weekday gaps are all reported (review 0ac5b4c)", () => {
    const fri = Date.parse("2026-11-27T20:00:00Z"), sun = Date.parse("2026-11-29T22:00:00Z");
    const c = [{ t: fri - H, o: 1, h: 2, l: 0.5, c: 1.5 }, { t: sun, o: 1, h: 2, l: 0.5, c: 1.5 }, { t: sun + 2 * H, o: 1, h: 2, l: 0.5, c: 1.5 }];
    expect(validateCandles(c, "H1", "forex", NOW).issues).toHaveLength(2);
    const weekday = [{ t: Date.parse("2026-11-30T01:00:00Z"), o: 1, h: 2, l: 0.5, c: 1.5 }, { t: Date.parse("2026-11-30T05:00:00Z"), o: 1, h: 2, l: 0.5, c: 1.5 }];
    expect(validateCandles(weekday, "H1", "forex", NOW).issues[0]).toMatch(/^gap/);
    expect(validateCandles(c, "H1", "crypto", NOW).issues.some((x) => x.startsWith("gap"))).toBe(true);
  });
  it("FRESH / DELAYED / STALE / CLOSED from the last closed candle and quote age", () => {
    const c = series(80, (i) => 2000 + i);
    expect(buildSnapshot(XAU, "H1", { candles: c, quote: quote(2080) }, NOW, NOW, false).status).toBe("FRESH");
    expect(buildSnapshot(XAU, "H1", { candles: c, quote: quote(2080, NOW - 10 * 60_000) }, NOW, NOW, false).status).toBe("DELAYED");
    expect(buildSnapshot(XAU, "H1", { candles: c, quote: quote(2080) }, NOW, NOW + 4 * H, false).status).toBe("STALE");
    const closed = buildSnapshot(XAU, "H1", { candles: c, quote: quote(2080, NOW, false) }, NOW, NOW, false);
    expect(closed.status).toBe("CLOSED");
    expect(analyze(closed, NOW).scenario).toMatchObject({ side: "WAIT", entry: null, sl: null, tp: null });
  });
  it("a gap keeps the price but no scenario is computed", () => {
    const c = series(80, (i) => 2000 + i).filter((_, i) => i !== 40);
    const a = analyze(buildSnapshot(BTC, "H1", { candles: c, quote: quote(2080) }, NOW, NOW, false), NOW);
    expect(a.scenario.side).toBe("WAIT");
    expect(a.scenario.reasons[0]).toMatch(/kualitas data/);
  });
});

describe("indicators and rule set", () => {
  it("EMA seeds with the SMA; Wilder ATR; fractal swings", () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([2, 3, 4]);
    const c = [10, 12, 11, 15, 13].map((x, i) => ({ t: i, o: x, h: x + 1, l: x - 1, c: x }));
    expect(atr(c, 2)).toBeCloseTo(3.375, 9); // TRs 3,2,5,3 → seed 2.5 → (2.5+5)/2=3.75 → (3.75+3)/2
    const s = swings([1, 2, 5, 2, 1, 0.5, 1, 2].map((x, i) => ({ t: i * H, o: x, h: x, l: x, c: x })));
    expect(s.highs.map((x) => x.price)).toEqual([5]);
    expect(s.lows.map((x) => x.price)).toEqual([0.5]);
  });
  it("rounding is directional and RR comes from the rounded levels", () => {
    expect(roundTo(1.234567, 5, "down")).toBe(1.23456);
    expect(roundTo(1.234561, 5, "up")).toBe(1.23457);
    expect(rrOf(100.0, 98.0, 103.1, 2)).toBe(1.55);
    expect(geometryOk("BUY", 100, 98, 103)).toBe(true);
    expect(geometryOk("SELL", 100, 98, 103)).toBe(false);
    expect(geometryOk("SELL", 100, 102, 97)).toBe(true);
  });
  it("NEUTRAL trend → WAIT with the concrete reason", () => {
    const a = analyze(buildSnapshot(XAU, "H1", { candles: series(100, () => 2000), quote: quote(2000) }, NOW, NOW, false), NOW);
    expect(a.trend).toBe("NEUTRAL");
    expect(a.scenario).toMatchObject({ side: "WAIT" });
    expect(a.scenario.reasons[0]).toMatch(/Tren tidak jelas/);
  });
  it("a BUY scenario satisfies the rule, geometry, min RR and expiry; numbers are the snapshot's", () => {
    const c = series(119, upPullback);
    const snap = buildSnapshot(XAU, "H1", { candles: c, quote: quote(c.at(-2)!.c) }, NOW, NOW, false); // review c3f9c91: actionable only with a fresh quote
    const a = analyze(snap, NOW);
    if (a.scenario.side === "WAIT") throw new Error(`expected BUY: ${a.scenario.reasons.join(" / ")}`);
    const s = a.scenario;
    expect(s.side).toBe("BUY");
    expect(geometryOk("BUY", s.entry!, s.sl!, s.tp!)).toBe(true);
    expect(s.rr).toBe(rrOf(s.entry!, s.sl!, s.tp!, 2));
    expect(s.rr!).toBeGreaterThanOrEqual(RULES.minRr);
    expect(s.entry).toBe(roundTo(snap.candles.at(-1)!.c, 2));
    expect(s.sl).toBe(roundTo(a.support!.price - RULES.slBufferAtr * a.indicators!.atr14, 2, "down"));
    expect(s.valid_until).toBe(new Date(Date.parse(snap.last_closed_at!) + RULES.validCandles * H).toISOString());
    // expiry and quote drift cancel it
    expect(cancelIfInvalid(a, Date.parse(s.valid_until!) + 1).scenario).toMatchObject({ side: "WAIT" });
    const far = { ...a, quote: quote(s.entry! + a.indicators!.atr14) };
    expect(cancelIfInvalid(far, NOW).scenario.reasons[0]).toMatch(/lebih dari/);
    const beyond = { ...a, quote: quote(s.sl! - 0.01) };
    expect(cancelIfInvalid(beyond, NOW).scenario.reasons[0]).toMatch(/melewati SL atau TP/);
  });
  it("SELL mirrors BUY (TP < entry < SL)", () => {
    const c = series(119, (i) => 6000 - upPullback(i));
    const a = analyze(buildSnapshot(XAU, "H1", { candles: c, quote: quote(c.at(-2)!.c) }, NOW, NOW, false), NOW);
    expect(a.trend).toBe("DOWN");
    if (a.scenario.side === "SELL") expect(geometryOk("SELL", a.scenario.entry!, a.scenario.sl!, a.scenario.tp!)).toBe(true);
    else expect(a.scenario.reasons[0]).toMatch(/Tren turun/);
  });
  it("not enough candles → WAIT", () => {
    expect(analyze(buildSnapshot(XAU, "H1", { candles: series(30, (i) => 2000 + i), quote: quote(2030) }, NOW, NOW, false), NOW).scenario.reasons[0]).toMatch(/minimal 60/);
  });
});

describe("active assets", () => {
  it("crypto ranked by relative quote volume; forex/metals by ATR move, never with volume", () => {
    const btcC = series(120, (i) => 90000 + i * 10).map((c, i) => ({ ...c, qv: i >= 97 ? 3000 : 1000 }));
    const btc = buildSnapshot(BTC, "H1", { candles: btcC, quote: { ...quote(91200), price_type: "LAST_TRADE", market_open: null, change_pct_24h: 1.5, quote_volume_24h: 5e9 } }, NOW, NOW, false);
    const eth = buildSnapshot(instrumentOf("ETH/USDT")!, "H1", { candles: series(120, (i) => 3000 + i), quote: { ...quote(3120), price_type: "LAST_TRADE", market_open: null, change_pct_24h: -1, quote_volume_24h: 1e9 } }, NOW, NOW, false);
    const gold = buildSnapshot(XAU, "H1", { candles: series(120, (i) => 2000 + i * 3), quote: quote(2360) }, NOW, NOW, false);
    const eur = buildSnapshot(instrumentOf("EUR/USD")!, "H1", { candles: series(120, (i) => 1.05 + i * 0.00001).map((c) => ({ ...c, h: c.h - 0.99, l: c.l + 0.99 })), quote: quote(1.051) }, NOW, NOW, false);
    const r = rankActivity([eth, btc, gold, eur].map((s) => activity(s, analyze(s, NOW))));
    expect(r.crypto.map((x) => x.instrument)).toEqual(["BTC/USDT", "ETH/USDT"]);
    expect(r.crypto[0].relative_volume).toBeGreaterThan(1);
    expect(r.crypto[0].quote_volume_24h).toBe(5e9);
    for (const x of r.fx_metal) { expect(x.quote_volume_24h).toBeNull(); expect(x.relative_volume).toBeNull(); expect(x.move_atr).not.toBeNull(); }
    expect(r.fx_metal.map((x) => x.instrument)).toHaveLength(2);
  });
});

describe("shared cache, de-duplication, limits, provider errors", () => {
  beforeEach(() => resetMarketMemory());
  const cfg = { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" };
  const fake = (calls: { n: number }, fail?: Error): Adapter => ({ credits: 1,
    candles: async () => { calls.n++; if (fail) throw fail; return series(80, (i) => 2000 + i); }, quote: async () => quote(2080) });
  it("one fetch for concurrent and later readers (cache shared across accounts)", async () => {
    const calls = { n: 0 }, deps: MarketDeps = { cfg, adapters: { twelvedata: fake(calls) }, now: () => NOW };
    const [a, b] = await Promise.all([getSnapshot("XAU/USD", "H1", deps), getSnapshot("XAU/USD", "H1", deps)]);
    await getSnapshot("XAU/USD", "H1", deps);
    expect(calls.n).toBe(1);
    expect(a.snapshot_id).toBe(b.snapshot_id);
  });
  it("429 → LIMITED, cool-down recorded, no retry", async () => {
    const calls = { n: 0 }, rpc: string[] = [];
    const db = { rpc: async (name: string) => { rpc.push(name); return { data: "OK", error: null }; }, from: () => ({ select: () => ({ eq: () => ({ gt: () => ({ maybeSingle: async () => ({ data: null }) }) }) }), upsert: async () => ({}) }) };
    const s = await getSnapshot("XAU/USD", "H1", { cfg, db: db as never, adapters: { twelvedata: fake(calls, new ProviderHttpError(429, "x", 30)) }, now: () => NOW });
    expect(s.status).toBe("LIMITED");
    expect(calls.n).toBe(1);
    expect(rpc.filter((x) => x === "mentor_market_block")).toHaveLength(1); // candles and quote each take their own credits
  });
  it("daily cap reached → LIMITED without any HTTP", async () => {
    const calls = { n: 0 }, db = { rpc: async () => ({ data: "DAY", error: null }), from: () => ({ select: () => ({ eq: () => ({ gt: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) };
    const s = await getSnapshot("XAU/USD", "H1", { cfg, db: db as never, adapters: { twelvedata: fake(calls) }, now: () => NOW });
    expect(s).toMatchObject({ status: "LIMITED" });
    expect(calls.n).toBe(0);
  });
  it("flag off / kill switch / unsupported / missing key are honest states", async () => {
    expect((await getSnapshot("XAU/USD", "H1", { cfg: marketConfig({}) })).status).toBe("DISABLED");
    expect((await getSnapshot("XAU/USD", "H1", { cfg: { ...cfg, killed: true } })).status).toBe("DISABLED");
    expect((await getSnapshot("AUD/USD", "H1", { cfg })).status).toBe("UNSUPPORTED");
    expect((await getSnapshot("XAU/USD", "H1", { cfg: { ...cfg, twelveKey: null } })).status_reason).toMatch(/Kredensial Twelve Data/);
    expect(marketConfig({ MENTOR_MARKET_MOCK: "1", VERCEL_ENV: "production" }).mock).toBe(false);
  });
  it("adapters map provider fields; Twelve Data JSON errors and missing bid/ask are not invented", async () => {
    const td = twelveData("k", (async (url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).Authorization).toBe("apikey k");
      if (String(url).includes("/quote")) return Response.json({ close: "2650.5", last_quote_at: NOW / 1000, is_market_open: true });
      return Response.json({ status: "ok", values: [{ datetime: "2026-11-30 09:00:00", open: "1", high: "2", low: "0.5", close: "1.5" }] });
    }) as never);
    expect((await td.candles(XAU, "H1"))[0]).toEqual({ t: Date.parse("2026-11-30T09:00:00Z"), o: 1, h: 2, l: 0.5, c: 1.5 });
    expect(await td.quote(XAU)).toMatchObject({ price: 2650.5, price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_open: true });
    const err = twelveData("k", (async () => Response.json({ status: "error", code: 429, message: "limit" })) as never);
    await expect(err.candles(XAU, "H1")).rejects.toMatchObject({ status: 429 });
    const bn = binance((async (url: string) => String(url).includes("ticker")
      ? Response.json({ lastPrice: "91000.1", bidPrice: "91000.0", askPrice: "91000.2", closeTime: NOW, priceChangePercent: "1.2", quoteVolume: "5000" })
      : Response.json([[NOW - H, "1", "2", "0.5", "1.5", "10", NOW - 1, "15"]])) as never);
    expect(await bn.quote(BTC)).toMatchObject({ price_type: "LAST_TRADE", bid: 91000, ask: 91000.2, mid: 91000.1, quote_volume_24h: 5000 });
    expect((await bn.candles(BTC, "H1"))[0].qv).toBe(15);
  });
});

describe("chat routing and follow-ups", () => {
  it.each([
    ["Silver sekarang bagaimana?", { kind: "VIEW", instruments: ["XAG/USD"], timeframe: "H1", explain: false }],
    ["Gold H1 ada skenario apa?", { kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1" }],
    ["Aset mana yang sedang aktif?", { kind: "ACTIVE" }],
    ["Bandingkan gold dengan silver.", { kind: "COMPARE", instruments: ["XAU/USD", "XAG/USD"] }],
    ["BTC M15 entry di mana?", { kind: "VIEW", instruments: ["BTC/USDT"], timeframe: "M15" }],
    ["harga minyak sekarang", { kind: "UNSUPPORTED" }],
    ["SL TP BBCA berapa?", { kind: "UNSUPPORTED", asked: "BBCA" }],
  ] as const)("%s", (m, want) => expect(routeMarket(m)).toMatchObject(want));
  it.each(["Apa itu ATR?", "Apa itu stop loss?", "Kenapa gold turun hari ini?", "Berita silver terbaru", "IHSG sekarang bagaimana?", "Bagaimana cara membaca candle gold?", "Halo"])(
    "%s is not a market request (concept/news paths keep it)", (m) => expect(routeMarket(m)).toBeNull());
  it("follow-ups inherit only from a market turn and only while they still point at it; explicit changes win", () => {
    const prior = routeMarket("Gold H1 ada skenario apa?")!;
    expect(routeMarket("SL TP-nya berapa dan kenapa?", prior)).toMatchObject({ kind: "VIEW", instruments: ["XAU/USD"], timeframe: "H1", explain: true });
    expect(routeMarket("kalau M15?", prior)).toMatchObject({ instruments: ["XAU/USD"], timeframe: "M15" });
    expect(routeMarket("kalau silver?", prior)).toMatchObject({ instruments: ["XAG/USD"] });
    expect(routeMarket("SL TP-nya berapa?", null)).toBeNull();
    expect(routeMarket("Apa itu RSI?", prior)).toBeNull();
    expect(routeMarket("terima kasih", prior)).toBeNull();
  });
});

describe("payload, deterministic text, AI validator", () => {
  beforeEach(() => resetMarketMemory());
  const deps: MarketDeps = { cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" },
    adapters: { twelvedata: { credits: 1, candles: async () => series(119, upPullback), quote: async () => quote(series(119, upPullback).at(-2)!.c) } }, now: () => NOW };
  let p: MarketPayload;
  beforeEach(async () => { p = await marketPayload(routeMarket("Gold H1 ada skenario apa?")!, deps); });
  const draft = (text: string, refs = [`market:${p.analyses[0].snapshot_id}`], kind = "SUMMARY") => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null,
    annotation_proposals: [], uncertainties: [], evidence_refs: refs, follow_up: null, sections: [{ kind, text, context_ids: [], evidence_refs: refs }] });
  it("the answer and card come from one analysis without a model", () => {
    const o = marketOutcome(INITIAL_STATE, p), a = p.analyses[0];
    expect(o.status).toBe("COMPLETED");
    expect(o.content.sections).toHaveLength(1); // one plain summary; levels live on the card (D-101)
    expect(o.content.sections[0].text).toMatch(/ada skenario BUY edukatif yang memenuhi syarat; entry, SL, dan TP ada di kartu/);
    expect(marketOutcome(INITIAL_STATE, p, { message: "harga gold berapa?" }).content.sections[0].text).toContain(a.quote!.price.toFixed(2));
    expect(o.content.uncertainties.join(" ")).toMatch(/bukan sinyal/);
  });
  it("accepts numbers of the snapshot, rejects any other number, side, probability, live claim or unknown ref", () => {
    const a = p.analyses[0], base = marketOutcome(INITIAL_STATE, p), s = a.scenario;
    expect(s.side).toBe("BUY");
    const ok = checkMarketDraft(draft("Gold punya skenario beli edukatif dari aturan: entry dekat support, SL di bawah support dengan buffer ATR14, dan RR memenuhi syarat; level persisnya di kartu."), p, base);
    expect(ok.ok).toBe(true);
    const bad = (t: string, refs?: string[]) => { const r = checkMarketDraft(draft(t, refs), p, base); return r.ok ? [] : r.errors.join(" | "); };
    expect(bad(`SL sebaiknya ${(s.sl! - 7).toFixed(2)}.`)).toMatch(/tidak boleh ditulis/);
    expect(bad(`SL ${s.sl!.toFixed(2)} sesuai kartu.`)).toMatch(/tidak boleh ditulis/); // review c3f9c91: even the snapshot's own level stays in the card
    expect(bad("Skenario SELL lebih aman.")).toMatch(/Arah SELL/);
    expect(bad("Peluang berhasil 70%.")).toMatch(/persentase|tidak ada/);
    expect(bad("Harga live dari broker mendukung.")).toMatch(/live/);
    expect(bad("Mentor membaca widget TradingView.")).toMatch(/TradingView/);
    expect(bad("Entry dekat support.", ["market:mkt_other"])).toMatch(/evidence_ref tidak dikenal/);
    expect(bad("Ini tidak menjamin hasil dan bukan saran sell.")).toEqual([]);
  });
});

describe("Indonesian market news (D-100)", () => {
  it("IHSG is the index, BBCA is a stock; both search Indonesian sources", async () => {
    expect(routeNews("IHSG sekarang bagaimana?", { now: NOW })).toMatchObject({ query: "IHSG IDX Composite latest news" });
    expect(routeNews("Berita BBCA terbaru", { now: NOW })).toMatchObject({ query: "BBCA bank central asia latest news" });
    expect(routeNews("Saham Indonesia apa yang sedang ramai di BEI?", { now: NOW })).toMatchObject({ query: "Bursa Efek Indonesia IHSG latest news" });
    let sent: URL | null = null;
    await braveNews("k", (async (u: URL) => { sent = u; return Response.json({ web: { results: [] } }); }) as never)("IHSG IDX Composite latest news", "pd");
    expect(sent!.searchParams.get("country")).toBe("ID");
    expect(sent!.searchParams.get("search_lang")).toBe("id");
    expect(sent!.searchParams.get("q")).toBe("IHSG IDX Composite berita terbaru");
    await braveNews("k", (async (u: URL) => { sent = u; return Response.json({ web: { results: [] } }); }) as never)("Gold XAU latest news", "pd");
    expect(sent!.searchParams.get("search_lang")).toBe("en");
  });
  it("“ramai” states it is news coverage; no volume/flow claim and no IDX price level from news", () => {
    const plan = routeNews("Saham Indonesia apa yang sedang ramai di BEI?", { now: NOW })!;
    if (!("query" in plan)) throw new Error("expected search plan");
    const src = [{ title: "IHSG ditutup menguat, saham bank jadi sorotan BEI", url: "https://www.idx.co.id/id/berita/1", description: "Bursa Efek Indonesia mencatat saham BBCA ramai dibicarakan.",
      pageDate: new Date(NOW - H).toISOString(), beforeCandle: false }];
    const news = bindNews(plan, src, false), base = newsOutcome(INITIAL_STATE, plan, news);
    expect(base.content.uncertainties.join(" ")).toMatch(/bukan volume, aktivitas perdagangan, atau arus beli/);
    const d = (text: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [], evidence_refs: ["news:1"], follow_up: null,
      sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: ["news:1"] }] });
    const errs = (t: string) => { const r = checkNewsDraft(d(t), news, base); return r.ok ? "" : r.errors.join(" | "); };
    expect(errs("Menurut pemberitaan, saham bank menjadi sorotan di BEI.")).toBe("");
    expect(errs("Saham BBCA mencatat volume tinggi dan arus beli kuat.")).toMatch(/volume, atau arus dana/);
    expect(errs("IHSG ditutup di level 7200.")).toMatch(/saham Indonesia tidak tersedia|tidak ada di sumber/);
  });
});
