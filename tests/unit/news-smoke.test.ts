// D-94 Production smoke (29 Oct 2026, turns 56882956 Tesla and f0869788 BTC), replayed offline from the stored Brave
// results (titles/snippets as returned, shortened). No network, no model.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { bindNews, braveNews, buildNewsPrompt, cachedNews, withImageTime, checkNewsDraft, NOT_ENOUGH, cleanText, extractFields, newsOutcome, numberKey, routeNews, symbolAsset, zonedTime, type NewsPlan, type NewsRequest, type NewsSource } from "@/mentor/news";
import { INITIAL_STATE } from "@/mentor/contracts/turn";

const src = (url: string, title: string, description: string, pageDate: string): NewsSource => ({ url, title, description, pageDate, beforeCandle: true });
const TESLA = [
  src("https://www.reuters.com/markets/companies/TSLA.O/", "Tesla Inc (TSLA.O) | Stock Price & Latest News", "Tesla registrations rose across several ​european markets in June, data showed on Wednesday", "2026-10-27T09:23:52"),
  src("https://finance.yahoo.com/quote/TSLA/", "Tesla, Inc. (TSLA) Stock Price, News, Quote & History - Yahoo Finance", "<strong>Trailing total returns as of 10/28/2026</strong>.", "2026-10-27T02:43:24"),
  src("https://www.cnn.com/markets/stocks/TSLA", "TSLA Stock Quote Price and Forecast | CNN", "Today 12:23pm ET 80 Tesla Drivers Face Criminal Charges", "2026-10-26T15:59:55"),
  src("https://247wallst.com/investing/2026/10/28/tesla-closed-up-4-at-407/", "Tesla Closed Up 4% at $407. Here's What a SpaceX Merger Could Mean", "Tesla $404.22 <strong>Elon Musk confirmed on SpaceX&#x27;s earnings call that both companies formed special committees</strong>", "2026-10-28T12:08:27"),
  src("https://www.marketbeat.com/instant-alerts/filing-tesla-inc-tsla-position-lifted-2026-10-28/", "Tesla, Inc. $TSLA Position Lifted by Total Clarity Wealth Management Inc.", "<strong>Total Clarity Wealth Management Inc. raised its holdings in Tesla</strong>", "2026-10-28T09:37:10"),
];
const BTC = [
  src("https://www.coindesk.com/", "CoinDesk: Bitcoin, Ethereum, XRP, Crypto News and Price Data", "Bitcoin treasury Datavault AI plunges 50%", "2026-10-29T00:53:53"),
  src("https://www.theblock.co/", "The Block: Bitcoin, Ethereum & Crypto News | Live Prices, Data & Indices", "BTCUSD$80,790.70-0.58% ETHUSD$2,342.56", "2026-10-28T17:53:53"),
  src("https://thecryptobasic.com/2026/10/28/tcb-daily-edition-what-happened-in-crypto-on-october-28-2026/", "TCB Daily Edition: What Happened in Crypto on October 28, 2026", "The Federal Reserve left its benchmark ... <strong>Bitcoin traded around $81,000 shortly after the announcement</strong>....", "2026-10-28T18:38:38"),
  src("https://www.fool.com/coverage/stock-market-today/2026/10/28/crypto-market-today-oct-28/", "Crypto Market Today, Oct. 28: Bitcoin and Altcoins Gain as Fed Decision Clears the Way", "<strong>Bitcoin extended its recovery above $81,000 as the Fed held interest rates steady</strong>, with investors now turning to the market&#x27;s next move.", "2026-10-28T21:10:01"),
  src("https://investingnews.com/cryptocurrency-market-recap/", "Today's Crypto News: Bitcoin, Ether and Altcoin Insights", "<strong>Bitcoin (BTC) was priced at US$81,473.50, trading 1.2 percent higher over the past 24 hours</strong>.", "2026-10-28T20:43:02"),
];
const plan = (m: string) => routeNews(m) as Extract<NewsPlan, { query: string }>;
const teslaPlan = plan("Kenapa Tesla turun 28 Oktober 2026 jam 21:30 WIB?");
const btcPlan = plan("Ada berita apa terkait BTC pada 28 Oktober 2026 jam 09:30 UTC?");

describe("D-94 smoke regressions", () => {
  it("home/quote/symbol pages are not event articles; relevant articles come first; unrelated pages capped at two", () => {
    const t = bindNews(teslaPlan, TESLA, false), b = bindNews(btcPlan, BTC, false);
    expect(t.sources.map((s) => [new URL(s.url).hostname, s.relevant])).toEqual([["247wallst.com", true], ["www.marketbeat.com", true], ["www.reuters.com", false], ["finance.yahoo.com", false]]);
    expect(b.sources.map((s) => s.relevant)).toEqual([true, true, true, false, false]);
    expect(b.sources.slice(3).map((s) => new URL(s.url).hostname)).toEqual(["www.coindesk.com", "www.theblock.co"]);
    // Only home/quote pages, or snippets far from the candle → no relevant source, the answer says so (no model call is made for it).
    const hubs = bindNews(btcPlan, BTC.slice(0, 2), false);
    expect(hubs.sources.some((s) => s.relevant)).toBe(false);
    expect(newsOutcome(INITIAL_STATE, btcPlan, hubs).content.sections[0].text).toMatch(/^Tidak ditemukan artikel yang membahas aset ini di sekitar waktu candle/);
    const old = bindNews(btcPlan, [{ ...BTC[2], pageDate: "2026-09-01T00:00:00Z" }], false);
    expect(old.sources[0].relevant).toBe(false);
  });

  it("snippets are plain text; a page time without a zone is never 'before the candle'", () => {
    const t = bindNews(teslaPlan, TESLA, false);
    expect(t.sources.map((s) => s.description).join(" ")).not.toMatch(/<\/?strong>|&#x27;|​/);
    expect(t.sources[0].description).toContain("SpaceX's earnings call");
    expect(t.sources.every((s) => !s.beforeCandle)).toBe(true); // all Tesla page_age values lacked a zone
    expect(cleanText("a &amp; b &lt;i&gt; &#0; &#x1F600;")).toBe("a & b <i> \u{1F600}");
    expect([zonedTime("2026-10-27T13:00:00Z"), zonedTime("2026-10-27T13:00:00+07:00"), zonedTime("2026-10-27T09:23:52"), zonedTime("2026-10-27")]).toEqual([true, true, false, false]);
    expect(bindNews(teslaPlan, [{ ...TESLA[3], pageDate: "2026-10-28T12:08:27Z" }], false).sources[0].beforeCandle).toBe(true);
  });

  it("f0869788: the asked time (09:30 UTC) and a reformatted source price (81.000 = $81,000) pass; new numbers still fail", () => {
    const news = bindNews(btcPlan, BTC, false);
    const base = newsOutcome(INITIAL_STATE, btcPlan, news);
    const draft = (summary: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [],
      sections: [{ kind: "SUMMARY", text: summary, context_ids: [], evidence_refs: ["news:1", "news:2", "news:3"] },
        { kind: "INTERPRETATION", text: "Keputusan The Fed mungkin ikut memengaruhi sentimen, tetapi sumber terbit setelah candle.", context_ids: [], evidence_refs: ["news:1"] }],
      uncertainties: ["Waktu kejadian pasti belum diketahui."] });
    const errs = (summary: string) => { const r = checkNewsDraft(draft(summary), news, base); return r.ok ? [] : r.errors; };
    expect(errs("Untuk candle 28 Oktober 2026 pukul 09:30 UTC, sumber melaporkan Bitcoin diperdagangkan sekitar 81.000 dolar setelah keputusan The Fed.")).toContain("Angka harga perlu jenis instrumen dan waktu harga berzona dalam sumber");
    expect(errs("Pada 9.30 UTC sumber menyebut harga di atas 81,000 dan naik 1.2 persen.")).toContain("Angka harga perlu jenis instrumen dan waktu harga berzona dalam sumber");
    expect(errs("Sumber menyebut Bitcoin sekitar 82.000 dolar.")).toEqual(["Angka 82.000 tidak ada di sumber yang dicantumkan"]);
    expect(errs("Pada 09:45 UTC Bitcoin bergerak.")).toEqual(["Angka 09:45 tidak ada di sumber yang dicantumkan"]);
    expect(errs("Sumber menyebut Bitcoin turun 50% saat candle.")).toEqual(["Angka 50 tidak ada di sumber yang dicantumkan"]); // only in an unrelated home page
    expect(numberKey("80.790,70")).toBe(numberKey("80,790.70"));
  });

  it("the fallback notice is the summary itself, next to the sources", () => {
    const news = bindNews(btcPlan, BTC, false);
    expect(newsOutcome(INITIAL_STATE, btcPlan, news, false, true).content.sections[0].text).toMatch(/^Saya belum bisa merangkum sumber/);
  });
});

describe("numberKey keeps value and precision (Codex review of 1e0df67)", () => {
  it.each([
    ["0.125", "125", false], ["0.005", "5", false], ["0,125", "0.125", true], ["0.125", "0.1250", true], ["1.25", "1,25", true],
    ["81.000", "81,000", true], ["80,790.70", "80.790,70", true], ["80,790.70", "80790.7", true], ["1.234.567", "1,234,567", true],
    ["81.000", "81", false], ["81.000", "81000", false], ["1.250", "1.25", false], ["09:30", "9:30", true], ["09:30", "9:31", false], ["007", "7", true],
  ])("%s vs %s → same %s", (a, b, same) => expect(numberKey(a) === numberKey(b)).toBe(same));

  it("validator: a source 0.125 percent never licenses 125 percent; the smoke formats still pass", () => {
    const p = routeNews("Ada berita apa terkait BTC pada 28 Oktober 2026 jam 09:30 UTC?") as Extract<NewsPlan, { query: string }>;
    const news = bindNews(p, [src("https://example.com/2026/10/28/btc", "Bitcoin fell 0.125 percent", "Bitcoin fell 0.125 percent near $81,000 on Oct 28.", "2026-10-28T08:00:00Z")], false);
    const base = newsOutcome(INITIAL_STATE, p, news);
    const errs = (text: string) => { const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [],
      sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: ["news:1"] }], uncertainties: ["Waktu kejadian belum diketahui."] }), news, base); return r.ok ? [] : r.errors; };
    expect(errs("Bitcoin turun 125 persen.")).toEqual(["Angka 125 tidak ada di sumber yang dicantumkan"]);
    expect(errs("Bitcoin turun 5 persen.")).toEqual(["Angka 5 tidak ada di sumber yang dicantumkan"]);
    expect(errs("Sumber melaporkan Bitcoin turun 0,125 persen di dekat 81.000 dolar pada 09:30 UTC.")).toEqual([]);
  });
});

// D-94 (3 Nov 2026, Production 44cef06f → 94ae19b2): natural-language cause questions, a date without its year, half-day
// clocks and the BTCUSD label chosen on RESOLVE.
describe("D-94 natural language routing", () => {
  const M = "kenapa terjaid penurunan pada bitcoin di tanggal 29 october jam 20.00 utc?";
  it("the exact repro assumes the current year, keeps 20:00 UTC, and an explicit year is not an assumption", () => {
    const now = Date.parse("2026-11-04T08:00:00Z");
    expect(routeNews(M, { now })).toMatchObject({ query: "Bitcoin BTC 2026-10-29 market announcement news", candleTime: "2026-10-29T20:00:00.000Z", assumedYear: "2026", request: { fields: { asset: "Bitcoin BTC", monthDay: "10-29", clock: "20:00", zoneMinutes: 0 } } });
    expect(routeNews(M.replace("29 october", "29 october 2026"), { now })).not.toHaveProperty("assumedYear");
    expect(routeNews(M.replace("29 october", "29 october 2026"))).toMatchObject({ candleTime: "2026-10-29T20:00:00.000Z" });
  });
  it("RESOLVE LABEL BTCUSD gives the asset and keeps the written instrument; pairs are an explicit small table", () => {
    expect(routeNews(M, { symbol: "BTCUSD", resolved: true })).toMatchObject({ assumedYear: expect.any(String), request: { fields: { asset: "Bitcoin BTC", instrument: "BTCUSD" } } });
    expect(symbolAsset("BINANCE:BTCUSDT.P")).toEqual({ asset: "Bitcoin BTC", instrument: "BINANCE:BTCUSDT.P" });
    expect(symbolAsset("ETH/USDT")).toEqual({ asset: "Ethereum ETH", instrument: "ETH/USDT" });
    expect(symbolAsset("XRPUSDT").asset).toBeUndefined(); // not in the table → the asset is asked, not guessed
    expect(symbolAsset("BTCEUR").asset).toBeUndefined();
  });
  it.each([
    ["kenapa terjadi kenaikan pada BTC 2026-10-29 jam 20:00 UTC?", "query"], ["kenapa Tesla anjlok 2026-10-29 jam 21:30 WIB?", "query"],
    ["kenapa bitcoin merosot tanggal 29 oktober?", "clarify"], // specific event, missing details → ask
    ["kenapa breakout gagal menyebabkan penurunan?", null], ["kenapa terjadi penurunan setelah support jebol?", null], ["mengapa ada kenaikan volume saat breakout?", null],
  ] as const)("%s → %s", (m, kind) => { const r = routeNews(m); expect(r === null ? null : "query" in r ? "query" : "clarify").toBe(kind); });
  it("half-day clocks: pagi/malam explicit, a bare 'jam 8' asks, 20.00/08:30 stay 24-hour", () => {
    expect([extractFields("jam 8 pagi").clock, extractFields("jam 8 malam").clock, extractFields("jam 1 siang").clock, extractFields("jam 4 sore").clock, extractFields("jam 12 malam").clock])
      .toEqual(["08:00", "20:00", "13:00", "16:00", "00:00"]);
    expect([extractFields("jam 20.00").clock, extractFields("jam 08:30").clock, extractFields("jam 8.30").clock]).toEqual(["20:00", "08:30", "08:30"]);
    const ask = routeNews("Ada berita apa soal BTC 2026-10-29 jam 8 UTC?")!;
    expect(ask).toMatchObject({ clarify: "Jam 8 itu pagi (08:00) atau malam (20:00)?" });
    expect(routeNews("malam", { prior: ask.request })).toMatchObject({ candleTime: "2026-10-29T20:00:00.000Z" });
    expect(routeNews("jam 8 pagi", { prior: ask.request })).toMatchObject({ candleTime: "2026-10-29T08:00:00.000Z" });
    expect(routeNews("Ada berita apa soal BTC 2026-10-29 jam 8 malam UTC+05:30?")).toMatchObject({ candleTime: "2026-10-29T14:30:00.000Z" });
  });
});

describe("rule 8 follows the news flag (ta2-p14 / ta3-p19)", () => {
  it("with news on the prompt never says news is unavailable and says what to write; off is unchanged", async () => {
    const { buildPrompt, newsRule8 } = await import("@/mentor/core/compile");
    const { DEFAULT_PREFERENCES } = await import("@/mentor/contracts/preferences");
    const p = (newsEnabled: boolean) => buildPrompt({ state: INITIAL_STATE, action: "ASK", message: "kenapa chart btc turun hari ini", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], newsEnabled }).system;
    expect(p(false)).toContain("Mentor tidak punya akses berita");
    expect(p(true)).not.toContain("tidak punya akses berita");
    expect(p(true)).toContain("tanggal lengkap dengan tahun, jam dan zona waktu");
    expect(p(true)).toContain("jangan menyebut fitur berita tidak tersedia");
    expect(newsRule8("x", true)).toBe("x");
  });
});

describe("continuation corrections replace the older form of a field (review of ecf1e66)", () => {
  const prior = routeNews("Ada berita apa soal BTC 2026-10-28 jam 09:30?")!; // asks the zone
  it("a corrected day/month replaces the full date (year kept from this request); a new year alone replaces it too", () => {
    expect(prior).toMatchObject({ clarify: "Zona waktu jam candle itu apa (misalnya UTC atau WIB)?", request: { fields: { date: "2026-10-28", clock: "09:30" } } });
    expect(routeNews("29 Oktober, UTC", { prior: prior.request })).toMatchObject({ query: "Bitcoin BTC 2026-10-29 market announcement news", candleTime: "2026-10-29T09:30:00.000Z" });
    expect(routeNews("2025, UTC", { prior: prior.request })).toMatchObject({ candleTime: "2025-10-28T09:30:00.000Z" });
    expect(routeNews("29 Oktober 2025 UTC", { prior: prior.request })).toMatchObject({ candleTime: "2025-10-29T09:30:00.000Z" });
  });
  it("a bare hour replaces the exact clock and asks pagi/malam instead of keeping 09:30", () => {
    const eight = routeNews("jam 8 UTC", { prior: prior.request })!;
    expect(eight).toMatchObject({ clarify: "Jam 8 itu pagi (08:00) atau malam (20:00)?" });
    expect(eight.request.fields.clock).toBeUndefined();
    expect(routeNews("malam", { prior: eight.request })).toMatchObject({ candleTime: "2026-10-28T20:00:00.000Z" });
    expect(routeNews("jam 21:15", { prior: eight.request })).toMatchObject({ candleTime: "2026-10-28T21:15:00.000Z" });
  });
  it("jam 12: siang = 12:00, malam = 00:00, and the answer maps the same way", () => {
    const twelve = routeNews("Ada berita apa soal BTC 2026-10-28 jam 12 UTC?")!;
    expect(twelve).toMatchObject({ clarify: "Jam 12 itu siang (12:00) atau malam (00:00)?" });
    expect(routeNews("siang", { prior: twelve.request })).toMatchObject({ candleTime: "2026-10-28T12:00:00.000Z" });
    expect(routeNews("malam", { prior: twelve.request })).toMatchObject({ candleTime: "2026-10-28T00:00:00.000Z" });
    expect([extractFields("jam 12 siang").clock, extractFields("jam 12 malam").clock]).toEqual(["12:00", "00:00"]);
  });
});

describe("bare hours 1–12: the offered labels, their values and the reply agree (review of ab5f68e)", () => {
  const BASE = "Ada berita apa soal BTC 2026-10-28 jam";
  const EXPECTED: Record<number, string> = {
    1: "Jam 1 itu dini hari (01:00) atau siang (13:00)?", 2: "Jam 2 itu dini hari (02:00) atau siang (14:00)?", 3: "Jam 3 itu dini hari (03:00) atau sore (15:00)?",
    4: "Jam 4 itu dini hari (04:00) atau sore (16:00)?", 5: "Jam 5 itu dini hari (05:00) atau sore (17:00)?", 6: "Jam 6 itu pagi (06:00) atau malam (18:00)?",
    7: "Jam 7 itu pagi (07:00) atau malam (19:00)?", 8: "Jam 8 itu pagi (08:00) atau malam (20:00)?", 9: "Jam 9 itu pagi (09:00) atau malam (21:00)?",
    10: "Jam 10 itu pagi (10:00) atau malam (22:00)?", 11: "Jam 11 itu pagi (11:00) atau malam (23:00)?", 12: "Jam 12 itu siang (12:00) atau malam (00:00)?",
  };
  it.each(Array.from({ length: 12 }, (_, i) => i + 1))("jam %i", (h) => {
    const ask = routeNews(`${BASE} ${h} UTC?`)!;
    expect(ask).toMatchObject({ clarify: EXPECTED[h] });
    const offered = [...("clarify" in ask ? ask.clarify : "").matchAll(/(dini hari|pagi|siang|sore|malam) \((\d{2}:\d{2})\)/g)].map((m) => [m[1], m[2]]);
    expect(offered).toHaveLength(2);
    for (const [label, value] of offered) {
      expect(routeNews(label, { prior: ask.request })).toMatchObject({ candleTime: `2026-10-28T${value}:00.000Z` }); // the reply
      expect(routeNews(`${BASE} ${h} ${label} UTC?`)).toMatchObject({ candleTime: `2026-10-28T${value}:00.000Z` }); // the first message
      expect(routeNews(value, { prior: ask.request })).toMatchObject({ candleTime: `2026-10-28T${value}:00.000Z` }); // a 24-hour reply
    }
  });
  it("'jam 1 malam' stays 01:00 (not bent to match a label); the old pairing that produced it is no longer offered", () => {
    expect(extractFields("jam 1 malam").clock).toBe("01:00");
    expect(extractFields("jam 1 dini hari").clock).toBe("01:00");
    expect(extractFields("jam 1 siang").clock).toBe("13:00");
    expect(routeNews(`${BASE} 1 UTC?`)).not.toMatchObject({ clarify: expect.stringContaining("malam (13:00)") });
  });
});

// Codex review of 81d8d810: a number belongs to the sources its section cites; conclusion first; reported facts apart from their
// possible link to the price; before-candle claims only from sources shown to predate the candle; snippets are not articles.
describe("news answer accuracy (offline fixtures, no Brave or model)", () => {
  const plan = (m: string) => routeNews(m) as Extract<NewsPlan, { query: string }>;
  const ask = plan("Ada berita apa terkait BTC pada 28 Oktober 2026 jam 09:30 UTC?");
  const cause = plan("Kenapa Bitcoin turun pada 28 Oktober 2026 jam 09:30 UTC?");
  const SRC = [
    src("https://example.com/2026/10/28/a", "Bitcoin slips", "Bitcoin slipped to $80,100 on Oct 28.", "2026-10-28T08:00:00Z"),
    src("https://example.org/2026/10/28/b", "Bitcoin steadies", "Bitcoin held near $79,600 on Oct 28.", "2026-10-28T11:00:00Z"),
    src("https://example.net/2026/10/28/c", "Bitcoin in focus", "Bitcoin traders watch $78,000.", "2026-10-28"),
  ];
  const before = 0, after = 1, unknown = 2;
  const sec = (kind: string, text: string, refs: number[]) => ({ kind, text, context_ids: [], evidence_refs: refs.map((i) => `news:${i + 1}`) });
  const check = (p: Extract<NewsPlan, { query: string }>, sections: object[], uncertainties = ["Waktu kejadian belum diketahui."]) => {
    const news = bindNews(p, SRC, false);
    const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections, uncertainties }), news, newsOutcome(INITIAL_STATE, p, news));
    return r.ok ? [] : r.errors;
  };
  const NOT_NUM = (n: string) => `Angka ${n} tidak ada di sumber yang dicantumkan`;
  const BEFORE_ERR = "Hanya sumber dengan available_before_candle true yang boleh disebut tersedia sebelum candle";

  it("wrong number reference: a number only in source 2 cannot be cited to source 1 (Codex repro)", () => {
    expect(check(ask, [sec("SUMMARY", "Sumber melaporkan Bitcoin di $79,600.", [before])])).toEqual([NOT_NUM("79,600")]);
    expect(check(ask, [sec("SUMMARY", "Sumber melaporkan Bitcoin di $79,600.", [after])])).toEqual([]);
    expect(check(ask, [sec("SUMMARY", "Bitcoin di $80,100.", [before]), sec("INTERPRETATION", "Level $80,100 mungkin diperhatikan pelaku pasar.", [after])])).toEqual([NOT_NUM("80,100")]);
  });
  it("uncertainties cite nothing: no source price, even one a section cited; request and page times stay allowed", () => {
    expect(check(ask, [sec("SUMMARY", "Bitcoin di $80,100.", [before])], ["Harga $80,100 belum dikonfirmasi."])).toEqual([NOT_NUM("80,100")]);
    expect(check(ask, [sec("SUMMARY", "Bitcoin di $80,100.", [before])], ["Kejadian sekitar 09:30 UTC belum dikonfirmasi; halaman bertanggal 2026-10-28."])).toEqual([]);
  });
  it("the request and candle times stay allowed in any section, and numberKey formats still match", () => {
    expect(check(ask, [sec("SUMMARY", "Pada 28 Oktober 2026 pukul 09:30 UTC, sumber menyebut 80.100 dolar.", [before])])).toEqual([]);
    expect(check(ask, [sec("SUMMARY", "Sumber menyebut 80.200 dolar.", [before])])).toEqual([NOT_NUM("80.200")]);
  });
  it("conflicting sources: both numbers need both sources cited", () => {
    expect(check(ask, [sec("SUMMARY", "Sumber memberi angka berbeda: $80,100 dan $79,600.", [before, after])])).toEqual([]);
    expect(check(ask, [sec("SUMMARY", "Sumber memberi angka berbeda: $80,100 dan $79,600.", [before])])).toEqual([NOT_NUM("79,600")]);
    expect(buildNewsPrompt("x", bindNews(ask, SRC, false)).system).toMatch(/angka berbeda.*jangan memilih salah satu/s);
  });
  it("a source after the candle or of unknown time is no evidence of being available before it", () => {
    for (const i of [after, unknown]) {
      expect(check(ask, [sec("SUMMARY", "Laporan ini sudah tersedia sebelum candle.", [i])])).toEqual([BEFORE_ERR]);
      expect(check(ask, [sec("SUMMARY", "Laporan ini belum terbukti tersedia sebelum candle.", [i])])).toEqual([]);
    }
    expect(check(ask, [sec("SUMMARY", "Laporan ini sudah tersedia sebelum candle.", [before])])).toEqual([]);
    expect(check(ask, [sec("SUMMARY", "Keduanya sudah beredar.", [before, after])])).toEqual([BEFORE_ERR]); // a mix does not qualify
    expect(check(ask, [sec("SUMMARY", "Ada laporan.", [before])], ["Sumber sudah tersedia sebelum candle."])).toEqual([BEFORE_ERR]);
    const data = JSON.parse(buildNewsPrompt("x", bindNews(ask, SRC, false)).input).DATA.sources;
    expect(data.map((s: { page_timing: string }) => s.page_timing)).toEqual(["sebelum_candle", "sesudah_candle", "tidak_diketahui"]);
  });
  it("insufficient evidence: the exact sentence first; a cause question citing only later or undated sources cannot conclude otherwise", () => {
    const need = `Kalimat pertama SUMMARY wajib: ${NOT_ENOUGH}`;
    expect(check(cause, [sec("SUMMARY", "Bitcoin mungkin turun karena sentimen.", [after])])).toEqual([need]);
    expect(check(cause, [sec("SUMMARY", "Bitcoin mungkin turun karena sentimen.", [unknown])])).toEqual([need]);
    expect(check(cause, [sec("SUMMARY", `${NOT_ENOUGH} Sumber melaporkan Bitcoin di $79,600.`, [after]), sec("INTERPRETATION", "Laporan itu mungkin berkaitan, tetapi terbit sesudah candle.", [after])])).toEqual([]);
    expect(check(cause, [sec("SUMMARY", "Laporan sebelumnya mungkin berkaitan dengan penurunan itu. Sumber melaporkan Bitcoin di $80,100.", [before])])).toEqual([]);
    expect(check(cause, [sec("SUMMARY", "Ada laporan sebelumnya.", [before])])).toEqual([need]); // conclusion not hedged
    expect(check(cause, [sec("SUMMARY", NOT_ENOUGH, [])])).toEqual([]);
    expect(check(ask, [sec("SUMMARY", "Sumber tidak membahasnya.", [])])).toEqual(["SUMMARY wajib cite sumber"]);
    expect(check(ask, [sec("SUMMARY", NOT_ENOUGH, []), sec("INTERPRETATION", "Mungkin karena sentimen.", [before])])).toEqual(["Sumber belum cukup: jangan menulis INTERPRETATION"]);
    expect(check(ask, [sec("INTERPRETATION", "Mungkin karena sentimen.", [before]), sec("SUMMARY", "Ada laporan.", [before])])).toEqual(["SUMMARY berisi kesimpulan dan harus di urutan pertama"]);
  });
  it("only the first SUMMARY's own sources can lift the sentence; another section cannot (Codex HOLD of ced2178)", () => {
    const need = `Kalimat pertama SUMMARY wajib: ${NOT_ENOUGH}`;
    const hedged = "Laporan itu mungkin berkaitan dengan penurunan.";
    const link = sec("INTERPRETATION", "Laporan lain mungkin berkaitan.", [before]);
    expect(check(cause, [sec("SUMMARY", hedged, [after])])).toEqual([need]);
    expect(check(cause, [sec("SUMMARY", hedged, [after]), link])).toEqual([need]);
    expect(check(cause, [sec("SUMMARY", hedged, [unknown]), link])).toEqual([need]);
    expect(check(cause, [sec("SUMMARY", hedged, [before])])).toEqual([]);
    expect(check(cause, [sec("SUMMARY", hedged, [before]), sec("INTERPRETATION", "Laporan lain mungkin berkaitan.", [after])])).toEqual([]);
    expect(check(cause, [sec("SUMMARY", `${NOT_ENOUGH} Sumber melaporkan Bitcoin di $79,600.`, [after]), link])).toEqual([]);
    expect(buildNewsPrompt("x", bindNews(cause, SRC, false)).system).toContain("SUMMARY itu sendiri mencantumkan sumber");
  });
  it("the plain source list also leads with the sentence on a cause question, only there", () => {
    const n = bindNews(cause, SRC, false);
    for (const out of [newsOutcome(INITIAL_STATE, cause, n), newsOutcome(INITIAL_STATE, cause, n, false, true), newsOutcome(INITIAL_STATE, cause, bindNews(cause, [], false))]) expect(out.content.sections[0].text.startsWith(`${NOT_ENOUGH} `)).toBe(true);
    expect(newsOutcome(INITIAL_STATE, ask, bindNews(ask, SRC, false)).content.sections[0].text).not.toContain(NOT_ENOUGH);
    expect(newsOutcome(INITIAL_STATE, cause, n, true).content.sections[0].text).toMatch(/^Pencarian berita sedang gagal/); // no search ran: nothing was weighed
  });
  it("snippets are not articles: disclosed on every answer with sources, and no claim of having read them", () => {
    const disclosed = /hanya memakai judul dan cuplikan indeks pencarian; isi artikel belum dibaca atau diverifikasi/;
    const n = bindNews(ask, SRC, false), base = newsOutcome(INITIAL_STATE, ask, n);
    expect(base.content.uncertainties.join(" ")).toMatch(disclosed);
    expect(newsOutcome(INITIAL_STATE, ask, n, false, true).content.uncertainties.join(" ")).toMatch(disclosed);
    expect(newsOutcome(INITIAL_STATE, ask, bindNews(ask, [], false)).content.uncertainties.join(" ")).not.toMatch(disclosed);
    const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections: [sec("SUMMARY", "Ada laporan.", [before])], uncertainties: ["Waktu belum diketahui."] }), n, base);
    expect(r.ok && r.outcome.content.uncertainties.join(" ")).toMatch(disclosed);
    const READ = "Jangan mengklaim isi artikel sudah dibaca atau diverifikasi";
    for (const t of ["Setelah membaca artikel, Bitcoin turun.", "Aku sudah memverifikasi laporan ini.", "Isi artikel menyebut Bitcoin turun.", "Laporan ini terverifikasi."]) expect(check(ask, [sec("SUMMARY", t, [before])])).toEqual([READ]);
    expect(check(ask, [sec("SUMMARY", "Isi laporan belum dibaca dan belum terverifikasi.", [before])])).toEqual([]);
  });
  it("a continued cause question keeps the cause flag from the original message", () => {
    const first = routeNews("Kenapa Bitcoin turun pada 28 Oktober jam 09:30 UTC?") as { request: NewsRequest };
    const next = routeNews("2026", { prior: first.request }) as Extract<NewsPlan, { query: string }>;
    expect(bindNews(next, SRC, false).cause).toBe(true);
    expect(bindNews(ask, SRC, false).cause).toBeUndefined();
  });
});

// Production 4 Nov 2026 ("kenapa gold turun tanggan 30 october jam 8 malem wib" → asked the asset → "gold xaausd" → model lesson → "2026").
describe("news routing usability (offline, no Brave or model)", () => {
  const NOW = Date.parse("2026-11-04T08:00:00Z");
  const route = (m: string, o: Parameters<typeof routeNews>[1] = {}) => routeNews(m, { now: NOW, ...o });
  const when = "2026-10-30 jam 09:00 UTC";

  it.each([
    // Commodities
    ["gold", "Gold XAU", undefined], ["GOLD", "Gold XAU", undefined], ["emas", "Gold XAU", undefined], ["xau", "Gold XAU", undefined], ["XAU", "Gold XAU", undefined],
    ["xauusd", "Gold XAU", "xauusd"], ["XAUUSD", "Gold XAU", "XAUUSD"], ["XAU/USD", "Gold XAU", "XAU/USD"], ["gold xauusd", "Gold XAU", "xauusd"], ["emas gold XAU", "Gold XAU", undefined],
    ["silver", "Silver XAG", undefined], ["perak", "Silver XAG", undefined], ["xagusd", "Silver XAG", "xagusd"], ["XAG/USD", "Silver XAG", "XAG/USD"],
    ["WTI", "WTI crude oil", undefined], ["minyak wti", "WTI crude oil", undefined], ["USOIL", "WTI crude oil", "USOIL"], ["brent", "Brent crude oil", undefined], ["crude oil Brent", "Brent crude oil", undefined], ["UKOIL", "Brent crude oil", "UKOIL"],
    // Forex
    ["EURUSD", "EUR/USD", "EURUSD"], ["eurusd", "EUR/USD", "eurusd"], ["EUR/USD", "EUR/USD", "EUR/USD"], ["eur/usd", "EUR/USD", "eur/usd"], ["GBPUSD", "GBP/USD", "GBPUSD"], ["gbp/usd", "GBP/USD", "gbp/usd"], ["USDJPY", "USD/JPY", "USDJPY"],
    // Crypto
    ["bitcoin", "Bitcoin BTC", undefined], ["BTC", "Bitcoin BTC", undefined], ["btcusdt", "Bitcoin BTC", "btcusdt"], ["BINANCE:BTCUSDT.P", "Bitcoin BTC", "BINANCE:BTCUSDT.P"], ["Ethereum", "Ethereum ETH", undefined], ["ETH/USDT", "Ethereum ETH", "ETH/USDT"], ["solana", "Solana SOL", undefined], ["SOL", "Solana SOL", undefined], ["SOLUSDT", "Solana SOL", "SOLUSDT"],
    // Stocks
    ["tesla", "Tesla TSLA", undefined], ["TSLA", "Tesla TSLA", undefined], ["Apple", "Apple AAPL", undefined], ["aapl", "Apple AAPL", undefined], ["NVDA", "NVDA", undefined],
  ])("%s → %s, instrument %s, in a message, a reply and an image symbol", (text, asset, instrument) => {
    expect(extractFields(text).asset).toBe(asset);
    expect(extractFields(text).instrument).toBe(instrument);
    expect(route(`Ada berita apa soal ${text} ${when}?`)).toMatchObject({ query: `${asset} 2026-10-30 market announcement news` });
    const asked = route(`Ada berita apa ${when}?`) as { clarify: string; request: NewsRequest };
    expect(asked.clarify).toBe("Aset apa yang kamu maksud?");
    const reply = route(text, { prior: asked.request }) as { query: string; request: NewsRequest };
    expect(reply.query).toBe(`${asset} 2026-10-30 market announcement news`);
    expect(reply.request.fields.instrument).toBe(instrument);
    expect(symbolAsset(text)).toEqual({ asset, instrument: text });
  });
  it("pairs, exchanges and contract types stay as written, never made identical", () => {
    const fields = (m: string) => (route(`Ada berita apa soal ${m} ${when}?`) as { request: NewsRequest }).request.fields;
    expect(["BTCUSD", "BTCUSDT", "BINANCE:BTCUSDT", "BTCUSDT.P"].map((m) => fields(m).instrument)).toEqual(["BTCUSD", "BTCUSDT", "BINANCE:BTCUSDT", "BTCUSDT.P"]);
    expect(extractFields("BTCUSD BTCUSDT")).toEqual({ asset: "Bitcoin BTC" }); // one asset; which pair is not chosen
    expect(symbolAsset("OANDA:XAUUSD")).toEqual({ asset: "Gold XAU", instrument: "OANDA:XAUUSD" });
    expect(bindNews(route(`Ada berita apa soal XAU/USD ${when}?`) as Extract<NewsPlan, { query: string }>, [], false).instrument).toBe("XAU/USD");
    expect(route(`Ada berita apa soal xauusd ${when}?`, { symbol: "XAUUSD" })).toMatchObject({ request: { fields: { instrument: "xauusd" } } }); // the message wins
    expect(route(`Ada berita apa soal gold ${when}?`, { symbol: "OANDA:XAUUSD" })).toMatchObject({ request: { fields: { instrument: "OANDA:XAUUSD" } } });
    expect(route(`Ada berita apa soal gold ${when}?`, { symbol: "XAGUSD", resolved: true })).toMatchObject({ request: { fields: { asset: "Silver XAG", instrument: "XAGUSD" } } });
  });
  it.each(["gold dan silver", "XAUUSD BTCUSDT", "EURUSD dan GBPUSD", "emas dan Tesla", "WTI dan Brent", "oil dan BTC"])("two assets ask, never pick: %s", (m) => {
    expect(extractFields(m).ambiguous).toBe("aset");
    expect(route(`Ada berita apa soal ${m} ${when}?`)).toMatchObject({ clarify: expect.stringContaining("lebih dari satu aset") });
  });
  it("oil alone asks WTI or Brent; the answer continues; silver does not ask again", () => {
    for (const m of ["oil", "minyak", "OIL", "crude"]) expect(extractFields(m)).toEqual({ oilUnclear: true });
    const asked = route(`Kenapa oil turun ${when}?`) as { clarify: string; request: NewsRequest };
    expect(asked.clarify).toBe("Minyak yang kamu maksud WTI atau Brent?");
    expect(route("brent", { prior: asked.request })).toMatchObject({ query: "Brent crude oil 2026-10-30 market announcement news" });
    expect(route("WTI", { prior: asked.request })).toMatchObject({ query: "WTI crude oil 2026-10-30 market announcement news" });
    expect(route(`Kenapa oil turun ${when}?`, { symbol: "BTCUSDT" })).toMatchObject({ clarify: "Minyak yang kamu maksud WTI atau Brent?" }); // the message beats the image
    expect(symbolAsset("OIL").asset).toBeUndefined();
    expect(route(`Kenapa silver turun ${when}?`)).toMatchObject({ query: "Silver XAG 2026-10-30 market announcement news" });
  });
  it.each(["Barrick Gold", "Newmont", "gold miners", "saham tambang emas", "saham emas", "gold mining", "perusahaan tambang emas"])("a mining company or stock is not the metal: %s", (m) => {
    expect(extractFields(m).asset).toBeUndefined();
  });
  it.each(["EUR", "GBP", "euro", "sol sepatu", "USD"])("an unmapped or unclear word is not guessed: %s", (m) => expect(extractFields(m).asset).toBeUndefined());

  it("the exact Production sequence: gold question, reply, year correction; date, clock, zone and message are kept", () => {
    const original = "kenapa gold turun tanggan 30 october jam 8 malem wib";
    expect(route(original)).toMatchObject({ query: "Gold XAU 2026-10-30 market announcement news", candleTime: "2026-10-30T13:00:00.000Z", assumedYear: "2026", request: { message: original } });
    // The row stored in Production asked the asset, without "malem" being read.
    const stored: NewsRequest = { message: original, fields: { monthDay: "10-30", clockHour12: 8, zoneMinutes: 420 } };
    for (const reply of ["gold xauusd", "gold xaausd"]) {
      const asked = route(reply, { prior: stored }) as { clarify: string; request: NewsRequest };
      expect(asked).toMatchObject({ clarify: "Jam 8 itu pagi (08:00) atau malam (20:00)?", request: { message: original, fields: { asset: "Gold XAU", monthDay: "10-30", clockHour12: 8, zoneMinutes: 420 } } });
      const done = route("malem", { prior: asked.request }) as Extract<NewsPlan, { query: string }>;
      expect(done).toMatchObject({ query: "Gold XAU 2026-10-30 market announcement news", candleTime: "2026-10-30T13:00:00.000Z", assumedYear: "2026", request: { message: original } });
      const fixed = route("maksudnya tahun 2025", { prior: { ...done.request, yearOnly: true } });
      expect(fixed).toMatchObject({ query: "Gold XAU 2025-10-30 market announcement news", candleTime: "2025-10-30T13:00:00.000Z", request: { message: original } });
      expect(fixed).not.toHaveProperty("assumedYear");
    }
  });
  it("after an answer on an assumed year only a year correction continues", () => {
    const done = route("kenapa gold turun 30 october jam 20:00 wib") as Extract<NewsPlan, { query: string }>;
    const prior = { ...done.request, yearOnly: true };
    for (const m of ["2025", "tahun 2025", "bukan 2026 tapi 2025", "bukan tahun 2026, seharusnya 2025."]) expect(route(m, { prior })).toMatchObject({ candleTime: "2025-10-30T13:00:00.000Z" });
    for (const m of ["Apa itu support?", "jam 8 itu bagaimana", "gold", "Apa yang terjadi di 2025?", "BTC 2025"]) expect(route(m, { prior })).toBeNull();
    expect(route("Kenapa BTC turun 2026-10-30 jam 09:00 UTC?", { prior })).toMatchObject({ query: "Bitcoin BTC 2026-10-30 market announcement news" }); // a new request
  });
  it.each([["jam 8 malem", "20:00"], ["JAM 8 MALEM", "20:00"], ["jam 1 malem", "01:00"], ["jam 12 malem", "00:00"], ["jam 8 malam", "20:00"]])("%s = %s", (m, clock) => expect(extractFields(m).clock).toBe(clock));
  it("'malem' alone answers the half-day question", () => expect(extractFields("malem").meridiem).toBe("malam"));

  describe("year assumed from the request time in Asia/Jakarta", () => {
    const q = "kenapa BTC turun 30 desember jam 09:00 UTC";
    it("31 Dec 17:30 UTC is already 1 Jan in Jakarta: the date would be in the future, so the year is asked; the answer wins", () => {
      const now = Date.parse("2026-12-31T17:30:00Z");
      const asked = routeNews(q, { now }) as { clarify: string; request: NewsRequest };
      expect(asked.clarify).toBe("Tanggal itu belum terjadi jika memakai tahun 2027. Tahun berapa yang kamu maksud?");
      expect(routeNews("2026", { prior: asked.request, now })).toMatchObject({ candleTime: "2026-12-30T09:00:00.000Z" });
      expect(routeNews("2026", { prior: asked.request, now })).not.toHaveProperty("assumedYear");
    });
    it("31 Dec 16:30 UTC is still 31 Dec 23:30 in Jakarta: the same year", () => {
      expect(routeNews(q, { now: Date.parse("2026-12-31T16:30:00Z") })).toMatchObject({ candleTime: "2026-12-30T09:00:00.000Z", assumedYear: "2026" });
    });
    it("a past date right after New Year uses the new year", () => {
      expect(routeNews("kenapa BTC turun 1 januari jam 09:00 UTC", { now: Date.parse("2027-01-02T00:00:00Z") })).toMatchObject({ candleTime: "2027-01-01T09:00:00.000Z", assumedYear: "2027" });
    });
    it("the future is never searched: assumed, explicit, later today", () => {
      expect(route("kenapa BTC turun 25 desember jam 09:00 UTC")).toMatchObject({ clarify: "Tanggal itu belum terjadi jika memakai tahun 2026. Tahun berapa yang kamu maksud?" });
      expect(route("kenapa BTC turun 25 desember 2026 jam 09:00 UTC")).toMatchObject({ clarify: "Tanggal 2026-12-25 belum terjadi. Tanggal berapa yang kamu maksud?" });
      expect(route("kenapa BTC turun 4 november 2026 jam 20:00 UTC")).toMatchObject({ clarify: expect.stringContaining("belum terjadi") });
      expect(route("kenapa BTC turun 4 november 2026 jam 07:00 UTC")).toHaveProperty("query");
    });
    it("the assumption is visible and stored", () => {
      const p = route(q.replace("30 desember", "30 oktober")) as Extract<NewsPlan, { query: string }>;
      const news = bindNews(p, BTC, false);
      expect(news.assumedYear).toBe("2026");
      expect(newsOutcome(INITIAL_STATE, p, news).content.uncertainties.join(" ")).toMatch(/Tahun 2026 diasumsikan dari waktu permintaan \(Asia\/Jakarta\)/);
      expect(JSON.parse(buildNewsPrompt("x", news).input).DATA.year_assumed).toBe("2026");
      const explicit = route("kenapa BTC turun 30 oktober 2026 jam 09:00 UTC") as Extract<NewsPlan, { query: string }>;
      expect(newsOutcome(INITIAL_STATE, explicit, bindNews(explicit, BTC, false)).content.uncertainties.join(" ")).not.toContain("diasumsikan");
    });
  });

  describe("latest news is not a past candle", () => {
    const iso = new Date(NOW).toISOString();
    it.each([["berita terbaru gold", "Gold XAU", 72], ["Ada berita apa soal BTC hari ini?", "Bitcoin BTC", 24], ["news terkini EURUSD", "EUR/USD", 72], ["latest news Tesla", "Tesla TSLA", 72], ["kabar emas hari ini", "Gold XAU", 24]])("%s: no candle clock, zone or date asked", (m, asset, hours) => {
      expect(route(m)).toMatchObject({ query: `${asset} latest news`, candleTime: iso, latestHours: hours });
    });
    it("a clear window goes to the search; historical searches keep theirs", async () => {
      const seen: string[] = [];
      const fetcher = (async (u: URL) => { seen.push(u.searchParams.get("freshness")!); return new Response(JSON.stringify({ web: { results: [] } })); }) as unknown as typeof fetch;
      const search = braveNews("k", fetcher);
      for (const m of ["berita BTC hari ini", "berita terbaru BTC", `Ada berita apa soal BTC ${when}?`]) { const p = route(m) as { query: string; freshness?: string }; await search(p.query, p.freshness); }
      expect(seen).toEqual(["pd", "2026-11-01to2026-11-04", "2026-10-28to2026-10-31"]);
    });
    it("an explicit time is the historical search; no asset asks, and the reply stays latest", () => {
      expect(route(`berita terbaru BTC ${when}`)).toMatchObject({ query: "Bitcoin BTC 2026-10-30 market announcement news" });
      const asked = route("berita terbaru") as { clarify: string; request: NewsRequest };
      expect(asked.clarify).toBe("Aset apa yang kamu maksud?");
      expect(route("silver", { prior: asked.request })).toMatchObject({ query: "Silver XAG latest news", latestHours: 72, candleTime: iso });
      expect(withImageTime(asked, ["2026-10-30 09:00 UTC"], NOW)).toBeNull();
    });
    it("old or undated pages are not called latest; the outcome says so without a candle", () => {
      const p = route("berita BTC hari ini") as Extract<NewsPlan, { query: string }>;
      const a = (url: string, pageDate: string | null) => ({ title: "Bitcoin report", url, description: "Bitcoin moved.", pageDate, beforeCandle: false });
      const news = bindNews(p, [a("https://e.com/1", "2026-11-04T07:00:00Z"), a("https://e.com/2", "2026-11-04T09:00:00Z"), a("https://e.com/3", "2026-11-03T07:00:00Z"), a("https://e.com/4", "2026-11-03"), a("https://e.com/5", "2026-11-01"), a("https://e.com/6", null)], false);
      const by = Object.fromEntries(news.sources.map((s) => [s.url.slice(-1), [s.relevant, s.timeUnverified, s.timeUnknown]]));
      expect(by["1"]).toEqual([true, false, false]); // an explicit zone, inside the window
      expect(by["4"]).toEqual([true, true, false]); // no zone, may be inside: a result found, not verified
      expect(by["6"]).toEqual([false, false, true]); // undated: listed apart
      expect(news.sources.filter((s) => s.relevant).length).toBe(2);
      expect(news.sources.some((s) => s.url.endsWith("5") && (s.relevant || s.timeUnknown))).toBe(false); // out by any offset
      expect(news).toMatchObject({ latestHours: 24, candleTime: iso }); expect(news).not.toHaveProperty("cause");
      expect(newsOutcome(INITIAL_STATE, p, news).content.sections[0].text).toBe("Hasil di bawah menyebut aset ini, tetapi rentang waktu publikasi sebagian sumber belum terverifikasi.");
      expect(newsOutcome(INITIAL_STATE, p, bindNews(p, [a("https://e.com/1", "2026-11-04T07:00:00Z")], false)).content.sections[0].text).toBe("Hasil di bawah terbit dalam 24 jam terakhir menurut waktu halaman, sampai waktu pencarian.");
      const none = bindNews(p, [a("https://e.com/5", "2026-11-01")], false);
      expect(newsOutcome(INITIAL_STATE, p, none).content.sections[0].text).toBe("Tidak ditemukan berita tentang aset ini dalam 24 jam terakhir menurut waktu halaman.");
      expect(newsOutcome(INITIAL_STATE, p, news).content.uncertainties.join(" ")).not.toMatch(/candle/);
      expect(JSON.parse(buildNewsPrompt("x", news).input).DATA).toMatchObject({ mode: "terbaru", window_hours: 24 });
    });
    it("the cache is bounded: within 15 minutes it keeps the time of that search, later it is not reused", async () => {
      const p = route("berita terbaru BTC") as Extract<NewsPlan, { query: string }>;
      const stored = bindNews(p, [{ title: "Bitcoin report", url: "https://e.com/1", description: "", pageDate: "2026-11-04T07:00:00Z", beforeCandle: false }], false);
      const db = { from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: [{ envelope: { news: stored } }], error: null }) }; return q; } } as never;
      const later = (m: number) => ({ ...p, candleTime: new Date(NOW + m * 60_000).toISOString() });
      expect(await cachedNews(db, "u", "c", later(15), NOW + 15 * 60_000)).toMatchObject({ cached: true, candleTime: iso, searchUsd: 0 });
      expect(await cachedNews(db, "u", "c", later(16), NOW + 16 * 60_000)).toBeNull();
      expect(await cachedNews(db, "u", "c", { ...p, query: "Gold XAU latest news" }, NOW)).toBeNull();
      expect(await cachedNews(db, "u", "c", { ...p, latestHours: 24 }, NOW)).toBeNull(); // another window
    });
  });

  it("nothing is taken from the TradingView widget: no symbol given → asked; the zone stays in the chart component", () => {
    expect(route("Ada berita apa jam 09:00 2026-10-30?")).toMatchObject({ clarify: "Aset apa yang kamu maksud?" });
    expect(route("Kenapa BTC turun 2026-10-30 jam 09:00?")).toMatchObject({ clarify: "Zona waktu jam candle itu apa (misalnya UTC atau WIB)?" });
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const usesZone = files("src").filter((f) => /aurum\.chartZone|aurum-chart-zone/.test(readFileSync(f, "utf8")));
    expect(usesZone).toEqual(["src/mentor/ui/TradingViewChart.tsx"]);
    for (const f of ["src/mentor/news.ts", "src/mentor/service.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/tv-advanced-chart|TradingViewChart/);
  });
  it("controls: BTC and Tesla behave as before", () => {
    expect(route("Kenapa BTC turun 2026-10-28 jam 09:30 UTC?")).toMatchObject({ query: "Bitcoin BTC 2026-10-28 market announcement news", candleTime: "2026-10-28T09:30:00.000Z" });
    expect(route("Kenapa Tesla turun 28 Oktober 2026 jam 21:30 WIB?")).toMatchObject({ query: "Tesla TSLA 2026-10-28 market announcement news", candleTime: "2026-10-28T14:30:00.000Z" });
    expect(route("Ada berita apa soal Tesla?")).toMatchObject({ clarify: "Tanggal candle atau peristiwa yang kamu maksud kapan?" });
    expect(route("Kenapa harga bitcoin turun?")).toHaveProperty("query", "Bitcoin BTC latest news");
    expect(route("Apa itu support?")).toBeNull();
    expect(route("gold", {})).toBeNull(); // no news request, no continuation
  });
});

// Codex HOLD of 5a2878c: relevance by the asset asked; a time that cannot be compared is not "recent"; "hari ini" has a date.
describe("news relevance and time basis (offline, no Brave or model)", () => {
  const NOW = Date.parse("2026-11-04T08:00:00Z");
  const route = (m: string, o: Parameters<typeof routeNews>[1] = {}) => routeNews(m, { now: NOW, ...o });
  const when = "2026-11-03 jam 09:00 UTC";
  const art = (title: string, description = "", pageDate: string | null = "2026-11-03T08:00:00Z", url = `https://e.com/news/${encodeURIComponent(title)}`) => ({ title, url, description, pageDate, beforeCandle: false });
  const relevant = (asset: string, a: ReturnType<typeof art>) => bindNews(route(`Ada berita apa soal ${asset} ${when}?`) as Extract<NewsPlan, { query: string }>, [a], false).sources[0].relevant;

  it.each([
    ["WTI", "Brent oil rally", "", false], ["WTI", "Brent crude oil rises", "", false], ["WTI", "Oil prices rise", "Crude climbed on supply fears.", false],
    ["WTI", "WTI crude falls", "", true], ["WTI", "Oil slides", "West Texas Intermediate fell 2 percent.", true], ["WTI", "Brent and WTI diverge", "", true],
    ["Brent", "WTI crude falls", "", false], ["Brent", "Oil slides", "Brent fell 2 percent.", true], ["Brent", "Brent and WTI diverge", "", true],
    ["Gold", "Barrick Gold earnings", "", false], ["Gold", "Barrick Gold mining shares rise", "", false], ["Gold", "Gold miners rally", "", false], ["Gold", "Newmont Corp results", "", false],
    ["Gold", "Gold hits a record", "", true], ["Gold", "XAU/USD slips", "", true], ["Gold", "Barrick Gold earnings beat", "Spot gold rose 1 percent on the day.", true], ["Gold", "Emas naik", "", true],
    ["Silver", "Silver miners rally", "", false], ["Silver", "Silver climbs with gold", "", true], ["Silver", "Gold climbs", "", false],
    ["EURUSD", "Euro slips against the dollar", "", true], ["EURUSD", "EUR/USD holds", "", true], ["EURUSD", "Dollar index rises", "", false], ["EURUSD", "GBP/USD holds", "", false],
    ["BTC", "Bitcoin falls", "", true], ["BTC", "Ethereum falls", "", false], ["Tesla", "TSLA drops", "", true], ["Tesla", "Apple drops", "", false], ["NVDA", "NVDA drops", "", true], ["NVDA", "AMD drops", "", false],
  ])("%s, article %s %s → relevant %s", (asset, title, description, ok) => expect(relevant(asset, art(title, description))).toBe(ok));
  it("a hub page stays out even when it names the asset; latest news uses the same reading", () => {
    expect(relevant("Gold", art("Gold price today", "", "2026-11-03T08:00:00Z", "https://e.com/"))).toBe(false);
    const p = route("berita terbaru WTI") as Extract<NewsPlan, { query: string }>;
    expect(bindNews(p, [art("Brent oil rally", "", "2026-11-04T07:00:00Z")], false).sources[0]).toMatchObject({ relevant: false, timeUnknown: false });
    expect(bindNews(p, [art("Brent and WTI diverge", "", "2026-11-04T07:00:00Z")], false).sources[0]).toMatchObject({ relevant: true, timeUnknown: false });
  });

  describe("a time without a zone is not verified as recent", () => {
    const p = route("berita gold hari ini") as Extract<NewsPlan, { query: string }>;
    const one = (pageDate: string | null, plan = p) => bindNews(plan, [art("Gold report", "", pageDate)], false);
    it("the earlier repro: 2026-11-03T00:01:00 without a zone may be summarised, but is not verified inside 24 hours", () => {
      const n = one("2026-11-03T00:01:00");
      expect(n.sources[0]).toMatchObject({ relevant: true, timeUnverified: true, timeUnknown: false, beforeCandle: false });
      expect(JSON.parse(buildNewsPrompt("x", n).input).DATA.sources[0].page_timing).toBe("belum_terverifikasi");
      expect(newsOutcome(INITIAL_STATE, p, n).content.sections[0].text).toBe("Hasil di bawah menyebut aset ini, tetapi rentang waktu publikasi sumbernya belum terverifikasi.");
    });
    it.each([
      ["2026-11-03T08:00:00Z", true, false, false], ["2026-11-03T07:59:59Z", false, false, false], ["2026-11-04T08:00:00Z", true, false, false], ["2026-11-04T08:00:01Z", false, false, false],
      ["2026-11-04T15:00:00+07:00", true, false, false], ["2026-11-03T14:59:00+07:00", false, false, false], // the same instants across zones
      ["2026-11-04T07:00:00", true, true, false], ["2026-11-04", true, true, false], [null, false, false, true], ["not a date", false, false, false],
      ["2026-11-01T00:00:00", false, false, false], ["2026-11-01", false, false, false], ["2026-11-06T12:00:00", false, false, false], // no offset reaches the window
    ])("%s → relevant %s, unverified %s, undated %s", (d, ok, unverified, undated) => expect(one(d).sources[0]).toMatchObject({ relevant: ok, timeUnverified: unverified, timeUnknown: undated }));
    it("an undated source stays a separate extra and is not sent to the model", () => {
      const n = one(null);
      expect(JSON.parse(buildNewsPrompt("x", n).input).DATA.sources).toEqual([]);
      expect(newsOutcome(INITIAL_STATE, p, n).content.sections[0].text).toBe("Belum ada sumber bertanggal dalam 24 jam terakhir. Sumber di bawah menyebut aset ini, tetapi tidak memiliki tanggal.");
    });
  });

  describe("the stored silver smoke (turn 5e0fa7eb, 4 Nov 2026), replayed offline with shortened text", () => {
    const AT = Date.parse("2026-11-04T15:51:26.900Z");
    const SILVER = [
      { title: "Silver forecast: XAG/USD near $49.00, one-year lows", url: "https://www.fxstreet.com/news/silver-price-forecast-xag-usd-trades-near-4900-one-year-lows-amid-us-political-shift-202611040452", description: "Silver around $49.20; a one-year low of $48.62.", pageDate: "2026-11-04T04:57:37", beforeCandle: false },
      { title: "What drives Silver price almost 4% on Wednesday?", url: "https://www.fxstreet.com/news/silver-price-forecast-xag-usd-rallies-vertically-as-democrats-take-control-of-houses-202611040722", description: "XAG/USD surges almost 4% to near $51.85.", pageDate: "2026-11-04T07:22:51", beforeCandle: false },
      { title: "Silver forecast: XAG/USD rallies to $52.00", url: "https://www.fxstreet.com/news/silver-price-forecast-xag-usd-rallies-to-5200-amid-lower-yields-weak-us-dollar-202611040950", description: "Silver reached $52.00 after a low at $48.62.", pageDate: "2026-11-04T10:24:24", beforeCandle: false },
      { title: "Silver forecast: XAG/USD reclaims $50", url: "https://www.fxstreet.com/news/silver-price-forecast-xag-usd-reclaims-50-as-oil-tumbles-bearish-trend-holds-202611021514", description: "Silver gains over 3.5%.", pageDate: "2026-11-02T15:23:02", beforeCandle: false },
      { title: "Silver forecast: bearish trend despite regaining $50", url: "https://www.tmgm.com/en-in/analysis/market-news/article/silver-price-forecast-xag-usd-reclaims-50-as-oil-tumbles-bearish-trend-holds-202611021514", description: "Yearly low of $48.47.", pageDate: "2026-11-02T16:18:55", beforeCandle: false },
    ];
    const plan = routeNews("Berita terbaru silver", { now: AT }) as Extract<NewsPlan, { query: string }>;
    const news = bindNews(plan, SILVER, false);
    const base = newsOutcome(INITIAL_STATE, plan, news);
    const check = (sections: object[], uncertainties = ["Pemicu pasti belum diketahui."]) => { const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections, uncertainties }), news, base); return r.ok ? [] : r.errors; };
    const sec = (kind: string, text: string, refs: number[]) => ({ kind, text, context_ids: [], evidence_refs: refs.map((n) => `news:${n}`) });
    const refOf = (title: string) => JSON.parse(buildNewsPrompt("x", news).input).DATA.sources.find((s: { title: string }) => s.title.startsWith(title)).ref as string;

    it("all five reach the synthesis, none verified inside the window or before anything", () => {
      const data = JSON.parse(buildNewsPrompt("Berita terbaru silver", news).input).DATA;
      expect(data.sources.length).toBe(5);
      expect(data.sources.every((s: { page_timing: string; available_before_candle: boolean }) => s.page_timing === "belum_terverifikasi" && s.available_before_candle === false)).toBe(true);
      expect(data.mode).toBe("terbaru");
      expect(news.sources.every((s) => s.relevant && s.timeUnverified && !s.timeUnknown && !s.beforeCandle)).toBe(true);
      expect(news).not.toHaveProperty("cause");
    });
    it("the base answer and every synthesis disclose the unverified time and the snippets", () => {
      const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections: [sec("SUMMARY", "Ditemukan laporan bahwa perak menyentuh $52.00.", [Number(refOf("Silver forecast: XAG/USD rallies").slice(5))])], uncertainties: ["Pemicu pasti belum diketahui."] }), news, base);
      expect(r.ok).toBe(true);
      const text = r.ok ? r.outcome.content.uncertainties.join(" ") : "";
      expect(text).toContain("rentang waktu publikasinya belum terverifikasi");
      expect(text).toContain("cuplikan indeks pencarian");
    });
    it("numbers stay per section and the reference stays exact: $52.00 only with its own source; conflicting prices need both", () => {
      const r52 = Number(refOf("Silver forecast: XAG/USD rallies").slice(5)), r85 = Number(refOf("What drives").slice(5));
      expect(check([sec("SUMMARY", "Sumber menyebut $52.00.", [r52])])).toEqual([]);
      expect(check([sec("SUMMARY", "Sumber menyebut $52.00.", [r85])])).toEqual(["Angka 52.00 tidak ada di sumber yang dicantumkan"]);
      expect(check([sec("SUMMARY", "Angka berbeda: $51.85 dan $52.00.", [r52, r85])])).toEqual([]);
    });
    it("they cannot be called certainly recent, available before a candle, or the cause", () => {
      const r = Number(refOf("What drives").slice(5));
      const RECENT = "Sumber dengan waktu belum terverifikasi tidak boleh disebut pasti terbit dalam periode pencarian";
      expect(check([sec("SUMMARY", "Laporan ini terbit hari ini.", [r])])).toEqual([RECENT]);
      expect(check([sec("SUMMARY", "Laporan muncul dalam beberapa jam terakhir.", [r])])).toEqual([RECENT]);
      expect(check([sec("SUMMARY", "Laporan muncul dalam 72 jam terakhir.", [r])])).toEqual(expect.arrayContaining([RECENT, "Angka 72 tidak ada di sumber yang dicantumkan"]));
      expect(check([sec("SUMMARY", "Rentang waktu publikasinya belum terverifikasi; belum tentu terbit hari ini.", [r])])).toEqual([]);
      expect(check([sec("SUMMARY", "Laporan ini sudah tersedia sebelum candle.", [r])])).toEqual(["Hanya sumber dengan available_before_candle true yang boleh disebut tersedia sebelum candle"]);
      expect(check([sec("INTERPRETATION", "Pemilu menyebabkan kenaikan.", [r]), sec("SUMMARY", "Ada laporan.", [r])])).toEqual(expect.arrayContaining(["Jangan menyatakan sebab pasti"]));
    });
    it("a cause question on such sources still needs the not-enough sentence", () => {
      const p = routeNews("kenapa silver naik hari ini", { now: AT }) as Extract<NewsPlan, { query: string }>;
      const n = bindNews(p, SILVER.slice(0, 3), false), b = newsOutcome(INITIAL_STATE, p, n);
      expect(n.sources.every((s) => s.relevant && s.timeUnverified && !s.beforeCandle)).toBe(true);
      const draft = (text: string) => { const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections: [sec("SUMMARY", text, [1])], uncertainties: ["Pemicu belum diketahui."] }), n, b); return r.ok ? [] : r.errors; };
      expect(draft("Pemilu mungkin mendorong kenaikan.")).toEqual([`Kalimat pertama SUMMARY wajib: ${NOT_ENOUGH}`]);
      expect(draft(`${NOT_ENOUGH} Sumber melaporkan kenaikan.`)).toEqual([]);
      expect(b.content.sections[0].text.startsWith(NOT_ENOUGH)).toBe(true);
    });
    it("clearly old, hub, other-asset and invalid pages stay out; an undated one is an extra after them all; news:n is the n-th source listed", () => {
      const mixed = bindNews(plan, [
        { ...SILVER[0], url: "https://e.com/news/old", title: "Silver old report", pageDate: "2026-10-20T10:00:00" },
        { ...SILVER[0], url: "https://e.com/", title: "Silver live prices", pageDate: "2026-11-04T10:00:00" },
        { ...SILVER[0], url: "https://e.com/news/gold", title: "Gold climbs", description: "Gold rose.", pageDate: "2026-11-04T10:00:00" },
        { ...SILVER[0], url: "https://e.com/news/bad", title: "Silver bad date", pageDate: "yesterday" },
        { ...SILVER[0], url: "https://e.com/news/undated", title: "Silver undated", pageDate: null },
        { ...SILVER[1], url: "https://e.com/news/unverified", title: "Silver no zone" },
        { ...SILVER[2], url: "https://e.com/news/verified", title: "Silver verified", pageDate: "2026-11-04T10:24:24Z" },
      ], false);
      const used = JSON.parse(buildNewsPrompt("x", mixed).input).DATA.sources.map((s: { ref: string; title: string }) => [s.ref, s.title]);
      expect(used).toEqual([["news:1", "Silver verified"], ["news:2", "Silver no zone"]]);
      expect(mixed.sources.slice(0, 3).map((s) => s.title)).toEqual(["Silver verified", "Silver no zone", "Silver undated"]); // the panel numbers these in order
      for (const [ref, title] of used) expect(mixed.sources[Number(ref.slice(5)) - 1].title).toBe(title);
      expect(mixed.sources.length).toBeLessThanOrEqual(5);
      expect(mixed.sources.filter((s) => ["Silver old report", "Silver live prices", "Gold climbs", "Silver bad date"].includes(s.title)).every((s) => !s.relevant && !s.timeUnverified && !s.timeUnknown)).toBe(true);
    });
    it("cached rows stored before this change are bound again: the stored turn's flags do not stick; the 15-minute cache stays", async () => {
      const stored = { ...bindNews(plan, SILVER.map((s) => ({ ...s, relevant: false, timeUnknown: true })), false) };
      expect(stored.sources.every((s) => s.relevant && s.timeUnverified && !s.timeUnknown)).toBe(true);
      const db = { from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: [{ envelope: { news: stored } }], error: null }) }; return q; } } as never;
      expect(await cachedNews(db, "u", "c", plan, AT + 15 * 60_000)).toMatchObject({ cached: true, searchUsd: 0 });
      expect(await cachedNews(db, "u", "c", plan, AT + 16 * 60_000)).toBeNull();
    });
  });

  describe("hari ini has a date in a stated zone", () => {
    it("'berita BTC hari ini jam 9' does not ask the date; the reading already past is taken; Jakarta is shown as assumed", () => {
      const r = route("berita BTC hari ini jam 9") as Extract<NewsPlan, { query: string }>;
      expect(r).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", candleTime: "2026-11-04T02:00:00.000Z", zoneAssumed: true }); // 15:00 WIB: 21:00 is still ahead
      const news = bindNews(r, [], false);
      expect(news).toMatchObject({ asked: { date: "2026-11-04", clock: "09:00", zoneMinutes: 420 }, zoneAssumed: true });
      expect(newsOutcome(INITIAL_STATE, r, news).content.uncertainties.join(" ")).toContain("dibaca menurut Asia/Jakarta");
    });
    it("both readings past: asks only the half of the day, then finishes", () => {
      const late = Date.parse("2026-11-04T15:00:00Z"); // 22:00 WIB
      const asked = routeNews("berita BTC hari ini jam 9", { now: late }) as { clarify: string; request: NewsRequest };
      expect(asked.clarify).toBe("Jam 9 itu pagi (09:00) atau malam (21:00)?");
      expect(routeNews("malem", { prior: asked.request, now: late })).toMatchObject({ candleTime: "2026-11-04T14:00:00.000Z" });
    });
    it("a time still ahead is never searched", () => {
      expect(route("berita BTC hari ini jam 20:00 WIB")).toMatchObject({ clarify: "Waktu itu belum terjadi hari ini. Jam berapa yang kamu maksud?" });
      expect(route("kenapa BTC turun hari ini jam 16:00")).toMatchObject({ clarify: "Waktu itu belum terjadi hari ini. Jam berapa yang kamu maksud?" });
    });
    it("'kenapa BTC turun hari ini' searches that day, invents no candle, and a cause stays not proven", () => {
      const r = route("kenapa BTC turun hari ini") as Extract<NewsPlan, { query: string }>;
      expect(r).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", candleTime: new Date(NOW).toISOString(), eventDay: { date: "2026-11-04", zoneMinutes: 420 }, zoneAssumed: true, freshness: "pd" });
      const n = bindNews(r, [art("Bitcoin falls", "", "2026-11-04T07:00:00Z"), art("Bitcoin old", "", "2026-11-03T16:59:00Z"), art("Bitcoin unknown", "", "2026-11-04T01:00:00")], false);
      expect(n).toMatchObject({ cause: true, eventDay: { date: "2026-11-04" } });
      expect(n).not.toHaveProperty("asked");
      expect(n.sources.map((s) => [s.title, s.relevant, s.timeUnverified, s.beforeCandle])).toEqual([["Bitcoin falls", true, false, false], ["Bitcoin unknown", true, true, false], ["Bitcoin old", false, false, false]]);
      const out = newsOutcome(INITIAL_STATE, r, n);
      expect(out.content.sections[0].text).toBe(`${NOT_ENOUGH} Hasil di bawah menyebut aset ini, tetapi rentang waktu publikasi sebagian sumber belum terverifikasi.`);
      const draft = (text: string) => { const v = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: ["news:1"] }], uncertainties: ["Waktu kejadian belum diketahui."] }), n, out); return v.ok ? [] : v.errors; };
      expect(draft("Laporan itu mungkin berkaitan.")).toEqual([`Kalimat pertama SUMMARY wajib: ${NOT_ENOUGH}`]); // no source counts as before a candle
      expect(draft(`${NOT_ENOUGH} Sumber melaporkan Bitcoin turun.`)).toEqual([]);
      expect(JSON.parse(buildNewsPrompt("x", n).input).DATA).toMatchObject({ asks_cause: true, mode: "terbaru", event_date: "2026-11-04", zone_assumed: true });
    });
    it("no asset asks only the asset; the reply keeps the day", () => {
      const asked = route("kenapa harga turun hari ini") as { clarify: string; request: NewsRequest };
      expect(asked.clarify).toBe("Aset apa yang kamu maksud?");
      expect(route("gold", { prior: asked.request })).toMatchObject({ query: "Gold XAU 2026-11-04 market announcement news", eventDay: { date: "2026-11-04" } });
      const missing = route("Ada berita apa soal BTC?") as { clarify: string; request: NewsRequest };
      expect(route("hari ini", { prior: missing.request })).toMatchObject({ eventDay: { date: "2026-11-04" } });
    });
    it("the date crosses zones: the stated zone wins, without an assumption", () => {
      const now = Date.parse("2026-11-04T18:00:00Z"); // already 5 Nov 01:00 in Jakarta, 5 Nov 03:00 in Jayapura; 4 Nov in UTC
      const at = (m: string) => routeNews(m, { now });
      expect(at("kenapa BTC turun hari ini")).toMatchObject({ eventDay: { date: "2026-11-05", zoneMinutes: 420 }, zoneAssumed: true });
      expect(at("kenapa BTC turun hari ini UTC")).toMatchObject({ eventDay: { date: "2026-11-04", zoneMinutes: 0 } });
      expect(at("kenapa BTC turun hari ini UTC")).not.toHaveProperty("zoneAssumed");
      expect(at("kenapa BTC turun hari ini WIT")).toMatchObject({ eventDay: { date: "2026-11-05", zoneMinutes: 540 } });
      expect(at("kenapa BTC turun hari ini jam 09:00 UTC")).toMatchObject({ candleTime: "2026-11-04T09:00:00.000Z", query: "Bitcoin BTC 2026-11-04 market announcement news" });
      expect(at("kenapa BTC turun hari ini jam 00:30 WIB")).toMatchObject({ candleTime: "2026-11-04T17:30:00.000Z", query: "Bitcoin BTC 2026-11-05 market announcement news" });
      const day = at("kenapa BTC turun hari ini") as Extract<NewsPlan, { query: string }>;
      expect(bindNews(day, [art("Bitcoin at midnight", "", "2026-11-04T17:00:00Z")], false).sources[0].relevant).toBe(true); // 00:00 WIB on the 5th
      expect(bindNews(day, [art("Bitcoin earlier", "", "2026-11-04T16:59:00Z")], false).sources[0].relevant).toBe(false);
    });
    it("an explicit date is not today; a bad zone asks; the widget is never a source", () => {
      expect(route("berita BTC hari ini 2026-11-03 jam 09:00 UTC")).toMatchObject({ candleTime: "2026-11-03T09:00:00.000Z" });
      expect(extractFields("hari ini 3 november").today).toBeUndefined();
      expect(route("kenapa BTC turun hari ini UTC+05:15")).toMatchObject({ clarify: expect.stringContaining("tidak didukung") });
    });
    it("the cache stays bound to 15 minutes and to the zone of that day", async () => {
      const r = route("kenapa BTC turun hari ini") as Extract<NewsPlan, { query: string }>;
      const stored = bindNews(r, [art("Bitcoin falls", "", "2026-11-04T07:00:00Z")], false);
      const db = { from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: [{ envelope: { news: stored } }], error: null }) }; return q; } } as never;
      expect(await cachedNews(db, "u", "c", r, NOW + 15 * 60_000)).toMatchObject({ cached: true, candleTime: new Date(NOW).toISOString(), eventDay: { date: "2026-11-04" } });
      expect(await cachedNews(db, "u", "c", r, NOW + 16 * 60_000)).toBeNull();
      expect(await cachedNews(db, "u", "c", { ...r, eventDay: { date: "2026-11-04", zoneMinutes: 0 } }, NOW)).toBeNull();
    });
    it.each(["Kenapa harga bisa turun?", "Apa itu support?", "Mengapa candle merah sering muncul?", "Kenapa bitcoin naik turun?", "Jelaskan arti gold standard"])("concept question stays with the mentor: %s", (m) => expect(route(m)).toBeNull());
  });
});

// Codex HOLD of 5657551: "hari ini" keeps the reference of the message that said it, across midnight.
describe("'hari ini' is frozen across a clarification (offline, no Brave or model)", () => {
  const BEFORE = Date.parse("2026-11-04T16:59:00Z"), AFTER = Date.parse("2026-11-04T17:01:00Z"); // 23:59 and 00:01 in Jakarta
  const first = routeNews("kenapa harga turun hari ini jam 9 pagi WIB", { now: BEFORE }) as { clarify: string; request: NewsRequest };

  it("the repro: the reply after midnight stays on 4 Nov and is not the future", () => {
    expect(first).toMatchObject({ clarify: "Aset apa yang kamu maksud?", request: { fields: { today: true, todayAt: BEFORE, zoneMinutes: 420, clock: "09:00" } } });
    const done = routeNews("BTC", { prior: first.request, now: AFTER }) as Extract<NewsPlan, { query: string }>;
    expect(done).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", candleTime: "2026-11-04T02:00:00.000Z", request: { fields: { todayAt: BEFORE } } });
    expect(done).not.toHaveProperty("zoneAssumed"); // WIB was written
  });
  it("control: a new 'hari ini' question after midnight uses the new date", () => {
    expect(routeNews("kenapa BTC turun hari ini jam 9 pagi WIB", { prior: first.request, now: AFTER })).toMatchObject({ clarify: "Waktu itu belum terjadi hari ini. Jam berapa yang kamu maksud?" });
    expect(routeNews("kenapa BTC turun hari ini", { now: AFTER })).toMatchObject({ query: "Bitcoin BTC 2026-11-05 market announcement news", eventDay: { date: "2026-11-05" } });
    expect(routeNews("kenapa BTC turun hari ini", { now: BEFORE })).toMatchObject({ eventDay: { date: "2026-11-04" } });
  });
  it("the default zone stays an assumption after the reply; a zone given later is explicit and dates the same moment", () => {
    const asked = routeNews("kenapa harga turun hari ini", { now: BEFORE }) as { request: NewsRequest };
    expect(routeNews("BTC", { prior: asked.request, now: AFTER })).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", eventDay: { date: "2026-11-04", zoneMinutes: 420 }, zoneAssumed: true });
    const inJayapura = routeNews("BTC WIT", { prior: asked.request, now: AFTER });
    expect(inJayapura).toMatchObject({ eventDay: { date: "2026-11-05", zoneMinutes: 540 } }); // 16:59 UTC is already the 5th there
    expect(inJayapura).not.toHaveProperty("zoneAssumed");
    expect(routeNews("BTC UTC", { prior: asked.request, now: AFTER })).toMatchObject({ eventDay: { date: "2026-11-04", zoneMinutes: 0 } });
  });
  it("several clarifications keep it; a later bare hour is read as of the first message", () => {
    const noon = Date.parse("2026-11-04T08:00:00Z"); // 15:00 WIB: 21:00 was still ahead
    const asked = routeNews("berita hari ini jam 9", { now: noon }) as { request: NewsRequest };
    expect(routeNews("BTC", { prior: asked.request, now: Date.parse("2026-11-04T18:00:00Z") })).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", candleTime: "2026-11-04T02:00:00.000Z" });
    const a2 = routeNews("kenapa harga turun hari ini jam 8", { now: BEFORE }) as { request: NewsRequest };
    const a3 = routeNews("gold", { prior: a2.request, now: AFTER }) as { clarify: string; request: NewsRequest };
    expect(a3.clarify).toBe("Jam 8 itu pagi (08:00) atau malam (20:00)?");
    expect(routeNews("malem", { prior: a3.request, now: AFTER + 60_000 })).toMatchObject({ candleTime: "2026-11-04T13:00:00.000Z", query: "Gold XAU 2026-11-04 market announcement news" });
  });
  it("the date changes only when the user corrects it", () => {
    expect(routeNews("BTC 3 november 2026", { prior: first.request, now: AFTER })).toMatchObject({ query: "Bitcoin BTC 2026-11-03 market announcement news", candleTime: "2026-11-03T02:00:00.000Z" });
    expect(routeNews("BTC 2026-11-02", { prior: first.request, now: AFTER })).toMatchObject({ candleTime: "2026-11-02T02:00:00.000Z" });
    const moved = routeNews("hari ini", { prior: first.request, now: AFTER }) as { request: NewsRequest };
    expect(moved.request.fields.todayAt).toBe(AFTER); // said again: the new moment
    expect(routeNews("BTC 3 november", { prior: first.request, now: AFTER })).toMatchObject({ assumedYear: "2026", candleTime: "2026-11-03T02:00:00.000Z" });
  });
  it("an event day ends: a page after it is not inside, and a late reply does not use the 24-hour search", () => {
    const asked = routeNews("kenapa harga turun hari ini", { now: BEFORE }) as { request: NewsRequest };
    const p = routeNews("BTC", { prior: asked.request, now: AFTER }) as Extract<NewsPlan, { query: string }>;
    const page = (d: string) => bindNews(p, [{ title: "Bitcoin report", url: "https://e.com/a", description: "", pageDate: d, beforeCandle: false }], false).sources[0].relevant;
    expect([page("2026-11-04T16:58:00Z"), page("2026-11-04T17:00:30Z")]).toEqual([true, false]);
    expect(p).not.toHaveProperty("freshness"); // past midnight the day no longer fits the last 24 hours
    expect(routeNews("BTC", { prior: asked.request, now: BEFORE })).toMatchObject({ freshness: "pd" });
    const late = routeNews("BTC", { prior: asked.request, now: Date.parse("2026-11-06T00:00:00Z") }) as Extract<NewsPlan, { query: string }>;
    expect(late).toMatchObject({ query: "Bitcoin BTC 2026-11-04 market announcement news", eventDay: { date: "2026-11-04" }, latestHours: 24 });
    expect(late).not.toHaveProperty("freshness"); // the date-based range of a dated query
  });
});

// Turn 8a9737d0 (5 Nov 2026, "Berita terbaru silver"), replayed offline with the stored snippets shortened. A model is not called:
// these prove what the synthesis receives and which answers the unchanged validator lets through, not what a model will write.
describe("reports in different directions: dates, order and attribution (offline, no Brave or model)", () => {
  const AT = Date.parse("2026-11-05T02:34:03.924Z");
  const stored = (title: string, slug: string, description: string, pageDate: string) => ({ title, url: `https://www.fxstreet.com/news/${slug}`, description, pageDate, beforeCandle: false });
  const SILVER = [
    stored("Silver forecast: XAG/USD near $49.00, one-year lows", "silver-trades-near-4900-202611040452", "Silver extends losses for a second day, around $49.20 during Asian hours on Wednesday; a one-year low of $48.62 on November 3.", "2026-11-04T04:52:24"),
    stored("What drives Silver price almost 4% on Wednesday?", "silver-rallies-202611040722", "Silver surges almost 4% to near $51.85 in the European trade on Wednesday after the US midterm elections.", "2026-11-04T07:28:28"),
    stored("Silver forecast: can XAG/USD hold near YTD low?", "silver-near-ytd-low-202611030754", "Renewed selling on Tuesday pushed Silver back towards last week's low.", "2026-11-03T22:13:55"),
    stored("Silver forecast: XAG/USD rallies to $52.00 amid lower yields, weak US Dollar", "silver-rallies-to-5200-202611040950", "Up more than 4% on the day so far, weekly highs at $52.00 after a fresh one-year low at $48.62 earlier.", "2026-11-04T10:24:24"),
    stored("Silver forecast: XAG/USD reclaims $50", "silver-reclaims-50-202611021514", "Silver gains over 3.5%.", "2026-11-02T15:23:02"),
  ];
  const plan = routeNews("Berita terbaru silver", { now: AT }) as Extract<NewsPlan, { query: string }>;
  const sec = (kind: string, text: string, refs: number[]) => ({ kind, text, context_ids: [], evidence_refs: refs.map((n) => `news:${n}`) });
  const check = (news: ReturnType<typeof bindNews>, sections: object[], uncertainties = ["Waktu kejadian belum diketahui."]) => {
    const r = checkNewsDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], evidence_refs: [], sections, uncertainties }), news, newsOutcome(INITIAL_STATE, plan, news));
    return r.ok ? [] : r.errors;
  };
  const news = bindNews(plan, SILVER, false);
  const data = JSON.parse(buildNewsPrompt("Berita terbaru silver", news).input).DATA;
  const ref = (start: string) => Number(data.sources.find((s: { title: string }) => s.title.startsWith(start)).ref.slice(5));
  const [fall, rise, rally] = [ref("Silver forecast: XAG/USD near"), ref("What drives"), ref("Silver forecast: XAG/USD rallies")];

  it("the prompt asks for report dates apart from the search time and today's price, order from the source text, and one attribution per report", () => {
    const { system } = buildNewsPrompt("x", news);
    expect(system).toMatch(/bedakan tanggal halaman dari tanggal kejadian/);
    expect(system).toMatch(/Jangan mengklaim harga live dari berita/);
    expect(system).toMatch(/urutannya hanya bila title\/description mendukungnya/);
    expect(system).toMatch(/page_date dan angka lain di luar isi sumber bukan dasar urutan/);
    expect(system).toMatch(/tulis bahwa urutannya belum dapat dipastikan/);
    expect(system).toMatch(/Cukup 1–3 SUMMARY singkat/);
    expect(system).toMatch(/2–4 sumber paling relevan/);
  });
  it("the model gets the search time and report days, but no clock without a zone and no URL to order by", () => {
    expect(data.search_time_utc).toBe("2026-11-05T02:34:03.924Z");
    expect(data.sources.map((s: { page_date: string }) => s.page_date).sort()).toEqual(["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-04", "2026-11-04"]);
    expect(JSON.stringify(data)).not.toMatch(/fxstreet|https?:|2026110\d{5}|04:52|07:28|10:24/);
    const zoned = bindNews(plan, [{ ...SILVER[0], pageDate: "2026-11-04T04:52:24Z" }], false);
    expect(JSON.parse(buildNewsPrompt("x", zoned).input).DATA.sources[0].page_date).toBe("2026-11-04T04:52:24Z"); // comparable: kept
    expect(news.sources.find((s) => s.title.startsWith("What drives"))!.pageDate).toBe("2026-11-04T07:28:28"); // the panel still shows what was stored
    const candle = routeNews("Ada berita apa soal silver 2026-11-04 jam 09:00 UTC?", { now: AT }) as Extract<NewsPlan, { query: string }>;
    const d = JSON.parse(buildNewsPrompt("x", bindNews(candle, SILVER.slice(0, 1), false)).input).DATA;
    expect([d.search_time_utc, d.mode, d.sources[0].page_date]).toEqual([null, "candle", "2026-11-04"]);
  });
  it("the wanted answer passes the unchanged validator: report dates, search date, order from the sessions, one section per report", () => {
    expect(check(news, [
      sec("SUMMARY", "Hasil pencarian 5 November memuat laporan bertanggal halaman 4 November; harganya bukan kondisi saat ini. Menurut isi sumber, penurunan terjadi pada sesi Asia dan kenaikan pada sesi Eropa hari Rabu.", [fall, rise]),
      sec("SUMMARY", "Satu laporan menyebut silver sekitar $49.20 pada sesi Asia hari Rabu, dekat terendah satu tahun $48.62.", [fall]),
      sec("SUMMARY", "Laporan kedua menyebut silver naik ke dekat $51.85 pada sesi Eropa setelah pemilu sela AS.", [rise]),
      sec("SUMMARY", "Laporan ketiga menyebut reli ke $52.00 setelah terendah $48.62.", [rally]),
      sec("INTERPRETATION", "Pemilu AS mungkin berkaitan dengan kenaikan itu, tetapi cuplikan tidak memastikan sebabnya.", [rise]),
    ], ["Rentang waktu publikasi belum terverifikasi."])).toEqual([]);
  });
  it("one section per report keeps attribution checkable: a price under the wrong report fails, as in the merged wording", () => {
    expect(check(news, [sec("SUMMARY", "Laporan ini menyebut $52.00.", [rise])])).toEqual(["Angka 52.00 tidak ada di sumber yang dicantumkan"]);
    expect(check(news, [sec("SUMMARY", "Hasil bertanggal halaman 4 November.", [rise]), sec("SUMMARY", "Silver sekitar $49.20.", [rise])])).toEqual(["Angka 49.20 tidak ada di sumber yang dicantumkan"]);
    expect(check(news, [sec("SUMMARY", "Hasil bertanggal halaman 9 November.", [rise])])).toEqual(["Angka 9 tidak ada di sumber yang dicantumkan"]);
  });
  it("control: different directions with no order in the text: only days reach the model, and the answer that says so passes", () => {
    const plain = bindNews(plan, [
      stored("Silver falls", "silver-falls-202611040100", "Silver fell 2% to $49.", "2026-11-04T01:00:00"),
      stored("Silver rises", "silver-rises-202611041100", "Silver rose 3% to $52.", "2026-11-04T11:00:00"),
    ], false);
    const d = JSON.parse(buildNewsPrompt("x", plain).input).DATA;
    expect(d.sources.map((s: { page_date: string }) => s.page_date)).toEqual(["2026-11-04", "2026-11-04"]); // nothing to read an order from
    expect(JSON.stringify(d)).not.toMatch(/01:00|11:00|20261104/);
    const up = Number(d.sources.find((s: { title: string }) => s.title === "Silver rises").ref.slice(5)), down = Number(d.sources.find((s: { title: string }) => s.title === "Silver falls").ref.slice(5));
    expect(check(plain, [
      sec("SUMMARY", "Laporan bertanggal halaman 4 November menunjukkan arah berbeda, dan urutannya belum dapat dipastikan.", [up, down]),
      sec("SUMMARY", "Satu laporan menyebut silver turun ke $49.", [down]),
      sec("SUMMARY", "Laporan lain menyebut silver naik ke $52.", [up]),
    ])).toEqual([]);
  });
  it("limit, stated: the validator does not read meaning, so an order without support or merged wording is not rejected here", () => {
    expect(check(news, [sec("SUMMARY", "Harga turun, kemudian melonjak; laporan lain menyebut hal serupa.", [fall, rise])])).toEqual([]);
  });
  it("order wording: the prompt steers away from the words the unchanged before-candle check refuses", () => {
    const BEFORE = "Hanya sumber dengan available_before_candle true yang boleh disebut tersedia sebelum candle";
    for (const t of ["Penurunan terjadi lebih dulu.", "Penurunan mendahului kenaikan.", "Harga turun sebelum kenaikan."]) expect(check(news, [sec("SUMMARY", t, [fall, rise])])).toEqual([BEFORE]);
    for (const t of ["Harga turun, kemudian naik.", "Harga turun, setelah itu naik."]) expect(check(news, [sec("SUMMARY", t, [fall, rise])])).toEqual([]);
    expect(buildNewsPrompt("x", news).system).toMatch(/tulis "kemudian" atau "setelah itu", bukan "lebih dulu", "mendahului" atau "sebelum penurunan\/kenaikan"/);
  });
});
