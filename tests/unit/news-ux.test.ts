import { describe, expect, it } from "vitest";
import { bindNews, buildNewsPrompt, checkNewsDraft, newsOutcome, routeNews, type NewsPlan, type NewsRequest, type NewsSource } from "@/mentor/news";
import { INITIAL_STATE } from "@/mentor/contracts/turn";

const NOW = Date.parse("2026-11-26T08:00:00Z");
const plan = (q: string, prior?: NewsRequest) => routeNews(q, { now: NOW, prior }) as Extract<NewsPlan, { query: string }>;
const source = (title: string, description: string, pageDate = "2026-11-26T06:00:00Z"): NewsSource => ({ title, description, pageDate, url: `https://example.com/${encodeURIComponent(title)}`, beforeCandle: false });
const draft = (text: string, refs: string[], uncertainties: string[] = []) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null,
  annotation_proposals: [], evidence_refs: [], sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: refs }], uncertainties });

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
    const prior = { message: "Silver XAG latest news", fields: { asset: "Silver XAG" }, followUp: true };
    expect(plan("Lalu apa yang perlu diperhatikan?", prior).query).toBe("Silver XAG latest news");
    expect(plan("Bagaimana dengan gold sekarang?", prior).query).toBe("Gold XAU latest news");
    expect(routeNews("Apa itu support?", { prior, now: NOW })).toBeNull();
  });

  it("accepts a concise cited answer and no boilerplate uncertainty", () => {
    const p = plan("Bagaimana kondisi silver sekarang?");
    const news = bindNews(p, [source("Silver market report", "Silver demand drew attention as the dollar eased.")], false);
    const result = checkNewsDraft(draft("Silver mendapat perhatian saat dolar melemah menurut laporan yang ditemukan.", ["news:1"]), news, newsOutcome(INITIAL_STATE, p, news));
    expect(result.ok).toBe(true);
    expect(buildNewsPrompt(p.request.message, news).system).toMatch(/langsung pada inti/);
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
