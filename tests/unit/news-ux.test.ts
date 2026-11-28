import { describe, expect, it } from "vitest";
import { bindNews, buildNewsPrompt, checkNewsDraft, newsOutcome, routeNews, type NewsPlan, type NewsRequest, type NewsSource } from "@/mentor/news";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { priorNewsRequest, serviceNewsPlan } from "@/mentor/service";

const NOW = Date.parse("2026-11-26T08:00:00Z");
const plan = (q: string, prior?: NewsRequest) => routeNews(q, { now: NOW, prior }) as Extract<NewsPlan, { query: string }>;
const source = (title: string, description: string, pageDate = "2026-11-26T06:00:00Z"): NewsSource => ({ title, description, pageDate, url: `https://example.com/${encodeURIComponent(title)}`, beforeCandle: false });
const draft = (text: string, refs: string[], uncertainties: string[] = []) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null,
  annotation_proposals: [], evidence_refs: [], sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: refs }], uncertainties });
const priorFrom = (news: ReturnType<typeof bindNews>, newsRequest?: NewsRequest) => {
  const q = { select: () => q, eq: () => q, neq: () => q, order: () => q, limit: () => q,
    maybeSingle: async () => ({ data: { status: "COMPLETED", envelope: { news, news_request: newsRequest } }, error: null }) };
  return priorNewsRequest({ from: () => q } as never, "owner", "conversation", "next-turn");
};

describe("news conversation UX (offline fixtures)", () => {
  it("routes current silver, broad forex, cause, trending topics, and gold/silver comparison", () => {
    expect(plan("Bagaimana kondisi silver sekarang?").query).toBe("Silver XAG latest news");
    expect(plan("Apa yang menggerakkan forex hari ini?").query).toContain("forex currencies central bank");
    expect(plan("Kenapa gold turun?").query).toBe("Gold XAU latest news");
    expect(plan("Aset atau topik trading apa yang sedang ramai?").query).toBe("financial markets trading news latest news");
    expect(plan("Bandingkan gold dengan silver").query).toBe("Gold XAU Silver XAG latest news");
    expect(plan("Berita bank sentral hari ini").query).toContain("bank sentral");
  });

  it("uses the previous news topic for follow-up, but a named new asset wins", () => {
    const prior = { message: "Silver XAG latest news", fields: { asset: "Silver XAG", latestHours: 72 }, followUp: true };
    expect(plan("Lalu apa yang perlu diperhatikan?", prior).query).toBe("Silver XAG latest news");
    expect(plan("Bagaimana dengan gold sekarang?", prior).query).toBe("Gold XAU latest news");
    expect(routeNews("Apa itu support?", { prior, now: NOW })).toBeNull();
    expect(routeNews("Bagaimana cara menghitung lot?", { prior, now: NOW })).toBeNull();
    expect(routeNews("Kenapa stop loss itu penting?", { prior, now: NOW })).toBeNull();
  });

  it("keeps a historical news follow-up at the same event time and instrument", () => {
    const prior: NewsRequest = { message: "Silver XAG 2026-10-28 market announcement news", fields: { asset: "Silver XAG", instrument: "XAG/USD", date: "2026-10-28", clock: "09:30", zoneMinutes: 0 }, followUp: true };
    expect(routeNews("Lalu apa yang perlu diperhatikan?", { prior, now: NOW })).toMatchObject({
      query: "Silver XAG 2026-10-28 market announcement news", candleTime: "2026-10-28T09:30:00.000Z", request: { fields: { instrument: "XAG/USD" } },
    });
  });

  it("new time words override historical follow-up time without carrying its candle clock", () => {
    const prior: NewsRequest = { message: "Silver XAG 2026-10-28 market announcement news", fields: { asset: "Silver XAG", instrument: "XAG/USD", date: "2026-10-28", clock: "09:30", zoneMinutes: 0 }, followUp: true };
    expect(routeNews("Lalu bagaimana dampaknya hari ini?", { prior, now: NOW })).toMatchObject({
      query: "Silver XAG 2026-11-26 market announcement news", eventDay: { date: "2026-11-26", zoneMinutes: 0 }, request: { fields: { instrument: "XAG/USD" } },
    });
    expect(routeNews("Lalu bagaimana dampaknya hari ini?", { prior, now: NOW })).not.toHaveProperty("request.fields.clock");
    expect(routeNews("Lalu bagaimana dampaknya sekarang?", { prior, now: NOW })).toMatchObject({
      query: "Silver XAG latest news", latestHours: 72, request: { fields: { instrument: "XAG/USD" } },
    });
    expect(routeNews("Lalu bagaimana dampaknya sekarang?", { prior, now: NOW })).not.toHaveProperty("request.fields.date");
    expect(routeNews("Lalu bagaimana dampaknya 2026-10-29?", { prior, now: NOW })).toMatchObject({
      query: "Silver XAG 2026-10-29 market announcement news", candleTime: "2026-10-29T09:30:00.000Z",
    });
    expect(routeNews("Lalu bagaimana dampaknya jam 14:00 WIB?", { prior, now: NOW })).toMatchObject({
      query: "Silver XAG 2026-10-28 market announcement news", candleTime: "2026-10-28T07:00:00.000Z",
    });
    const wibPrior: NewsRequest = { ...prior, fields: { ...prior.fields, zoneMinutes: 420 } };
    expect(routeNews("Lalu bagaimana dampaknya hari ini?", { prior: wibPrior, now: Date.parse("2026-11-26T18:00:00Z") })).toMatchObject({
      eventDay: { date: "2026-11-27", zoneMinutes: 420 }, query: "Silver XAG 2026-11-27 market announcement news",
    });
  });

  it("service chooses the tutor for independent concepts after news", async () => {
    const previous = bindNews(plan("Berita terbaru silver"), [], false);
    const prior = await priorFrom(previous);
    expect(serviceNewsPlan(true, "ASK", "Bagaimana cara menghitung lot?", prior, NOW)).toBeNull();
    expect(serviceNewsPlan(true, "ASK", "Kenapa stop loss itu penting?", prior, NOW)).toBeNull();
    expect(serviceNewsPlan(true, "ASK", "Lalu apa yang perlu diperhatikan?", prior, NOW)).toMatchObject({ query: "Silver XAG latest news" });
    expect(serviceNewsPlan(true, "ASK", "Bagaimana dengan gold sekarang?", prior, NOW)).toMatchObject({ query: "Gold XAU latest news" });
    expect(serviceNewsPlan(false, "ASK", "Berita terbaru silver", prior, NOW)).toBeNull();
  });

  it("service carries the historical timestamp and instrument into a news follow-up", async () => {
    const previous = bindNews(plan("Ada berita apa soal XAG/USD 2026-10-28 jam 09:30 UTC?"), [], false);
    const prior = await priorFrom(previous);
    expect(serviceNewsPlan(true, "ASK", "Lalu apa yang perlu diperhatikan?", prior, NOW)).toMatchObject({
      query: previous.query, candleTime: previous.candleTime, request: { fields: { instrument: "XAG/USD" } },
    });
    expect(serviceNewsPlan(true, "ASK", "Lalu bagaimana dampaknya hari ini?", prior, NOW)).toMatchObject({
      query: "Silver XAG 2026-11-26 market announcement news", eventDay: { date: "2026-11-26", zoneMinutes: 0 },
    });
    expect(serviceNewsPlan(true, "ASK", "Lalu bagaimana dampaknya sekarang?", prior, NOW)).toMatchObject({ query: "Silver XAG latest news" });
  });

  it("service keeps the original event day across midnight", async () => {
    const previous = bindNews(plan("Kenapa BTC turun hari ini?"), [], false);
    const prior = await priorFrom(previous);
    expect(serviceNewsPlan(true, "ASK", "Lalu apa yang perlu diperhatikan?", prior, NOW + 24 * 60 * 60_000)).toMatchObject({
      query: previous.query, eventDay: previous.eventDay,
    });
  });

  it("service preserves an assumed historical year and still accepts an explicit correction", async () => {
    const original = plan("Ada berita apa soal silver 28 Oktober jam 09:30 UTC?");
    const previous = bindNews(original, [], false);
    const prior = await priorFrom(previous, original.request);
    expect(serviceNewsPlan(true, "ASK", "Lalu apa yang perlu diperhatikan?", prior, NOW)).toMatchObject({ query: previous.query, candleTime: previous.candleTime });
    expect(serviceNewsPlan(true, "ASK", "2025", prior, NOW)).toMatchObject({ query: "Silver XAG 2025-10-28 market announcement news" });
  });

  it("accepts a concise cited answer and no boilerplate uncertainty", () => {
    const p = plan("Bagaimana kondisi silver sekarang?");
    const news = bindNews(p, [source("Silver market report", "Silver demand drew attention as the dollar eased.")], false);
    const result = checkNewsDraft(draft("Silver mendapat perhatian saat dolar melemah menurut laporan yang ditemukan.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(result.ok).toBe(true);
    expect(buildNewsPrompt(p.request.message, news).system).toMatch(/langsung pada inti/);
  });

  it("UAT silver: prompt steers repair away from unverified prices and unsupported section kinds", () => {
    const question = "Bagaimana kondisi silver hari ini, apa faktor penggeraknya, dan apa yang perlu diperhatikan?";
    const p = routeNews(question, { now: Date.parse("2026-11-28T13:15:16Z") }) as Extract<NewsPlan, { query: string }>;
    const news = bindNews(p, [
      source("Silver rebounds on Friday", "Fresh buying lifted Silver on Friday after this week's sell-off to $38.20.", "2026-11-27T16:28:01"),
      source("Silver rally and risk appetite", "Easing tariff concerns and a recovery in risk appetite were cited as factors; spot silver traded above $44.", "2026-11-27T17:38:12"),
    ], false);
    const system = buildNewsPrompt(question, news).system;
    expect(system).toMatch(/Jenis section hanya SUMMARY atau INTERPRETATION; jangan buat LEARNING_NOTE/);
    expect(system).toMatch(/Abaikan angka harga\/level.*jenis instrumen.*waktu harga dengan tanggal, jam, serta zona/);
    expect(system).toMatch(/cukup SUMMARY yang menyebut faktor menurut sumber/);
    const base = newsOutcome(INITIAL_STATE, p, news);
    expect(checkNewsDraft(draft("Laporan yang ditemukan menggambarkan silver rebound pada Jumat setelah penurunan pekan itu. Cuplikan lain menyebut kekhawatiran tarif yang mereda dan selera risiko yang membaik sebagai faktor yang perlu dipantau.", ["news:1", "news:2"]), news, base).ok).toBe(true);
    expect(checkNewsDraft(draft("Harga silver sekarang $44.", ["news:2"]), news, base).ok).toBe(false);
    expect(checkNewsDraft(draft("Tarif pasti menyebabkan silver naik.", ["news:2"]), news, base).ok).toBe(false);
  });

  it("keeps stale and undated results out of synthesis, and never invents a reason", () => {
    const p = plan("Kenapa gold turun?");
    const news = bindNews(p, [source("Gold report", "Gold fell as yields rose.", "2026-11-01T06:00:00Z"), source("Gold summary", "Gold declined.", "")], false);
    expect(news.sources.some((s) => s.relevant)).toBe(false);
    expect(JSON.parse(buildNewsPrompt(p.request.message, news).input).DATA.sources).toEqual([]);
    expect(newsOutcome(INITIAL_STATE, p, news).content.sections[0].text).toMatch(/Belum ada sumber bertanggal/);
  });

  it("keeps conflicting reports attributed and rejects a certain cause", () => {
    const p = plan("Kenapa gold turun?");
    const news = bindNews(p, [source("Gold falls", "Gold fell as yields rose."), source("Gold rebounds", "Gold rose later as the dollar weakened.")], false);
    const base = newsOutcome(INITIAL_STATE, p, news);
    expect(checkNewsDraft(draft("Laporan yang ditemukan memberi arah berbeda: gold turun, lalu naik menurut sumber masing-masing.", ["news:1", "news:2"]), news, base).ok).toBe(true);
    const bad = checkNewsDraft(draft("Yield pasti menyebabkan gold turun.", ["news:1"]), news, base);
    expect(bad.ok).toBe(false);
  });

  it("rejects an unsupported current price and explains failed search without sources", () => {
    const p = plan("Bagaimana kondisi silver sekarang?");
    const news = bindNews(p, [source("Silver report", "Silver was quoted at USD 80 in a market recap.")], false);
    const result = checkNewsDraft(draft("Harga silver sekarang USD 80.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContain("Angka harga perlu jenis instrumen dan waktu harga berzona dalam sumber");
    expect(checkNewsDraft(draft("Cuplikan membahas silver; harga live belum tersedia.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news)).ok).toBe(true);
    for (const denial of ["Saya tidak memiliki harga live.", "Tidak ada harga live dari sumber ini.", "Harga live belum tersedia."])
      expect(checkNewsDraft(draft(denial, ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news)).ok, denial).toBe(true);
    const liveClaim = checkNewsDraft(draft("Harga live silver naik sekarang.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(liveClaim.ok).toBe(false);
    if (!liveClaim.ok) expect(liveClaim.errors).toContain("Berita tidak membuktikan harga live");
    const mixed = checkNewsDraft(draft("Saya tidak memiliki harga live. Harga live silver naik sekarang.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(mixed.ok).toBe(false);
    expect(newsOutcome(INITIAL_STATE, p, null, true).content.sections[0].text).toMatch(/Pencarian berita sedang gagal/);
  });

  it("does not turn a few headlines into a whole-market demand ranking", () => {
    const p = plan("Aset atau topik trading apa yang sedang ramai?");
    const news = bindNews(p, [source("Gold market report", "Gold drew news coverage today.")], false);
    const bad = checkNewsDraft(draft("Gold adalah aset paling ramai di seluruh pasar.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toContain("Hasil berita tidak membuktikan peringkat, volume, atau arus dana seluruh pasar");
  });
});
