// D-94 Production smoke (29 Oct 2026, turns 56882956 Tesla and f0869788 BTC), replayed offline from the stored Brave
// results (titles/snippets as returned, shortened). No network, no model.
import { describe, expect, it } from "vitest";
import { bindNews, checkNewsDraft, cleanText, newsOutcome, numberKey, routeNews, zonedTime, type NewsPlan, type NewsSource } from "@/mentor/news";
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
      sections: [{ kind: "SUMMARY", text: summary, context_ids: [], evidence_refs: ["news:1", "news:2"] },
        { kind: "INTERPRETATION", text: "Keputusan The Fed mungkin ikut memengaruhi sentimen, tetapi sumber terbit setelah candle.", context_ids: [], evidence_refs: ["news:1"] }],
      uncertainties: ["Waktu kejadian pasti belum diketahui."] });
    const errs = (summary: string) => { const r = checkNewsDraft(draft(summary), news, base); return r.ok ? [] : r.errors; };
    expect(errs("Untuk candle 28 Oktober 2026 pukul 09:30 UTC, sumber melaporkan Bitcoin diperdagangkan sekitar 81.000 dolar setelah keputusan The Fed.")).toEqual([]);
    expect(errs("Pada 9.30 UTC sumber menyebut harga di atas 81,000 dan naik 1.2 persen.")).toEqual([]);
    expect(errs("Sumber menyebut Bitcoin sekitar 82.000 dolar.")).toEqual(["Angka 82.000 tidak ada di sumber"]);
    expect(errs("Pada 09:45 UTC Bitcoin bergerak.")).toEqual(["Angka 09:45 tidak ada di sumber"]);
    expect(errs("Sumber menyebut Bitcoin turun 50% saat candle.")).toEqual(["Angka 50 tidak ada di sumber"]); // only in an unrelated home page
    expect(numberKey("80.790,70")).toBe(numberKey("80,790.70"));
  });

  it("the fallback notice is the summary itself, next to the sources", () => {
    const news = bindNews(btcPlan, BTC, false);
    expect(newsOutcome(INITIAL_STATE, btcPlan, news, false, true).content.sections[0].text).toMatch(/^Ringkasan otomatis belum lolos pemeriksaan/);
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
    expect(errs("Bitcoin turun 125 persen.")).toEqual(["Angka 125 tidak ada di sumber"]);
    expect(errs("Bitcoin turun 5 persen.")).toEqual(["Angka 5 tidak ada di sumber"]);
    expect(errs("Sumber melaporkan Bitcoin turun 0,125 persen di dekat 81.000 dolar pada 09:30 UTC.")).toEqual([]);
  });
});
