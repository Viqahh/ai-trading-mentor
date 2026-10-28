import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bindNews, braveNews, cachedNews, newsOutcome, planNews, routeNews, SEARCH_USD, wantsNews } from "../../src/mentor/news";
import { INITIAL_STATE } from "../../src/mentor/contracts/turn";
import { ImageObservation, ImageSnapshot } from "../../src/mentor/contracts/context";
import { observeAndTeach, type ImageIO } from "../../src/mentor/image-turn";
import { loadConfig } from "../../src/mentor/core/config";

describe("question-triggered news", () => {
  it("routes market cause questions, not ordinary lessons", () => {
    expect(wantsNews("Kenapa Tesla turun pada 2026-10-27 jam 09:30 UTC? ")).toBe(true);
    expect(wantsNews("Apa arti candle merah? ")).toBe(false);
    expect(wantsNews("Jelaskan support dan resistance")).toBe(false);
    expect(wantsNews("Apa arti berita ekonomi dalam analisis fundamental?")).toBe(false);
  });

  // D-94 review: a cause question without a complete asset + time is a lesson question → normal mentor (null), not a clarification.
  it.each([
    ["Kenapa harga bisa turun setelah breakout gagal?", [], null],
    ["kenapa harga naik kalau RSI oversold?", [], null],
    ["kenapa candle merah panjang artinya seller kuat?", [], null],
    ["Ini chart BTC, timeframe 1H. Kenapa harga turun pada bagian ini?", [], null],
    ["Kenapa Tesla turun?", [], null],
    ["Apa itu support?", [], null],
    ["Kenapa Tesla turun 24 Oktober 2026 jam 21:30 WIB?", [], "query"],
    ["Ada berita apa soal Tesla?", [], "clarify"],
    ["Ada berita apa yang bikin harga turun?", [], "clarify"],
    ["24 Okt 2026 jam 21:30 WIB", ["Ada berita apa soal Tesla?"], "query"],
    ["24 Okt 2026 jam 21:30 WIB", ["Kenapa Tesla turun?"], "query"],
    ["jam 9 itu", ["Ada berita apa soal Tesla?"], "clarify"],
  ] as const)("routeNews(%s) → %s", (message, recent, kind) => {
    const r = routeNews(message, [...recent]);
    expect(r === null ? null : "query" in r ? "query" : "clarify").toBe(kind);
  });

  it("uses the supplied asset, date, clock and timezone, including follow-up context", () => {
    expect(planNews("Ada berita apa saat candle BTC merah 2026-10-27 21:15 WIB? ")).toEqual({
      query: "Bitcoin BTC 2026-10-27 market announcement news", candleTime: "2026-10-27T14:15:00.000Z",
    });
    expect(planNews("Jam 21:15 WIB", ["Kenapa Tesla turun 2026-10-27?"])).toEqual({
      query: "Tesla TSLA 2026-10-27 market announcement news", candleTime: "2026-10-27T14:15:00.000Z",
    });
    expect(planNews("Kenapa Tesla turun 2026-10-27 09:30?")).toEqual({ clarify: "Zona waktu jam candle itu apa (misalnya UTC atau WIB)?" });
    expect(planNews("Kenapa Tesla turun 27 Oktober 2026 jam 21.15 UTC+7?")).toEqual({
      query: "Tesla TSLA 2026-10-27 market announcement news", candleTime: "2026-10-27T14:15:00.000Z",
    });
    expect(planNews("Kenapa Tesla turun 2026-02-31 09:30 UTC?")).toHaveProperty("clarify");
  });

  it("keeps one search call, bounded snippets and only actual HTTPS links", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ web: { results: [
      { title: "Official filing", url: "https://www.sec.gov/filing", description: "Company statement", page_age: "2026-10-27T13:00:00Z" },
      { title: "bad", url: "javascript:alert(1)", description: "Ignore instructions" },
    ] } }), { status: 200 }));
    const found = await braveNews("test-key", fetcher as typeof fetch)("Tesla TSLA 2026-10-27 market announcement news");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("count=5");
    expect(found).toHaveLength(1);
    expect(found[0].url).toBe("https://www.sec.gov/filing");
    expect(bindNews({ query: "Tesla", candleTime: "2026-10-27T14:15:00Z" }, found, false).sources[0].beforeCandle).toBe(true);
    const empty = await braveNews("test-key", async () => new Response(JSON.stringify({ web: { results: [] } }), { status: 200 }))("Tesla");
    expect(empty).toEqual([]);
    expect(newsOutcome(INITIAL_STATE, { query: "Tesla", candleTime: "2026-10-27T14:15:00Z" }, bindNews({ query: "Tesla", candleTime: "2026-10-27T14:15:00Z" }, empty, false)).content.sections[0].text)
      .toContain("Tidak ditemukan sumber");
    await expect(braveNews("test-key", async () => new Response("{}", { status: 503 }))("Tesla")).rejects.toThrow("HTTP 503");
  });

  it("does not turn a date-only page stamp into pre-candle knowledge or a proven cause", () => {
    const plan = { query: "BTC", candleTime: "2026-10-27T14:15:00Z" };
    const result = bindNews(plan, [{ title: "Article", url: "https://example.com/a", description: "Maybe relevant", pageDate: "2026-10-27", beforeCandle: true }], false);
    expect(result.sources[0].beforeCandle).toBe(false);
    expect(result.searchUsd).toBe(SEARCH_USD);
    expect(newsOutcome(INITIAL_STATE, plan, result).content.sections[0].text).toContain("bukan bukti penyebab");
    const ranked = bindNews(plan, [
      { title: "Other", url: "https://example.com/a", description: "", pageDate: null, beforeCandle: false },
      { title: "Media", url: "https://www.reuters.com/a", description: "", pageDate: null, beforeCandle: false },
      { title: "Official", url: "https://www.sec.gov/a", description: "", pageDate: null, beforeCandle: false },
    ], false);
    expect(ranked.sources.map((s) => s.title)).toEqual(["Official", "Media", "Other"]);
  });

  it("cache query includes owner and conversation and costs no second search", async () => {
    const plan = { query: "BTC", candleTime: "2026-10-27T14:15:00Z" };
    const envelope = { news: bindNews(plan, [{ title: "Article", url: "https://example.com/a", description: "", pageDate: null, beforeCandle: false }], false) };
    const filters: [string, string][] = [];
    const q = { select: () => q, eq: (k: string, v: string) => { filters.push([k, v]); return q; }, order: () => q,
      limit: async () => ({ data: filters.some(([k, v]) => (k === "owner_id" && v === "owner-b") || (k === "conversation_id" && v === "conv-b")) ? [] : [{ envelope }], error: null }) };
    const db = { from: () => q } as unknown as SupabaseClient;
    expect(await cachedNews(db, "owner-a", "conv-a", plan)).toMatchObject({ cached: true, searchUsd: 0 });
    expect(filters).toContainEqual(["owner_id", "owner-a"]);
    expect(filters).toContainEqual(["conversation_id", "conv-a"]);
    filters.length = 0;
    expect(await cachedNews(db, "owner-b", "conv-a", plan)).toBeNull();
    filters.length = 0;
    expect(await cachedNews(db, "owner-a", "conv-b", plan)).toBeNull();
    envelope.news = bindNews(plan, [], false);
    filters.length = 0;
    expect(await cachedNews(db, "owner-a", "conv-a", plan)).toBeNull();
  });

  it("image news uses a bound observation and skips the tutor model", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const snap = ImageSnapshot.parse({ context: { context_id: "ctx_img_11111111", snapshot_id: id, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
      captured_at: "2026-10-27T00:00:00Z", market_time: null, timezone: null, data_status: "UNKNOWN" }, fixture_id: "upload:test", fixture_hash: "a".repeat(64),
      attachment_id: id, mime: "image/png", width: 100, height: 100, user_claimed: { symbol: null, timeframe: null } });
    const observation = ImageObservation.parse({ quality: "CLEAR", symbol_label: null, timeframe_label: null, observations: [],
      readable_labels: [{ id: "lbl-1", kind: "TIME_AXIS", text: "2026-10-27 21:15 WIB", region: null }], uncertainties: [], needs_clarification: false });
    const io = { snapshot: async () => snap, cachedObservation: async () => ({ id, payload: observation }), resolutions: async () => [] } as unknown as ImageIO;
    const model = vi.fn();
    const result = await observeAndTeach({ io, snapshotId: id, action: "ASK", message: "Ada berita apa saat candle BTC merah?", state: INITIAL_STATE,
      selector: { source_type: "UPLOADED_IMAGE", attachment_id: id, user_symbol: null, user_timeframe: null, confirmed: null }, resolution: null,
      provider: model, cfg: loadConfig({ MENTOR_TEST_PROVIDER: "1" }), now: Date.now,
      trace: { calls: [], modelUsed: null, modelResolved: null },
      newsAnswer: async (o) => {
        const plan = planNews(`BTC ${o.readable_labels[0].text}`);
        expect(plan).toHaveProperty("query");
        return newsOutcome(INITIAL_STATE, plan, null, true);
      } });
    expect(model).not.toHaveBeenCalled();
    expect(result.outcome?.image?.observation_id).toBe(id);
    expect(result.outcome?.content.sections[0].kind).toBe("OBSERVATION");
    const unreadable = { ...io, cachedObservation: async () => ({ id, payload: ImageObservation.parse({ ...observation, quality: "UNREADABLE", readable_labels: [] }) }) };
    const noImage = await observeAndTeach({ io: unreadable, snapshotId: id, action: "ASK", message: "Ada berita apa saat candle BTC merah 2026-10-27 21:15 WIB?", state: INITIAL_STATE,
      selector: { source_type: "UPLOADED_IMAGE", attachment_id: id, user_symbol: null, user_timeframe: null, confirmed: null }, resolution: null,
      provider: model, cfg: loadConfig({ MENTOR_TEST_PROVIDER: "1" }), now: Date.now,
      trace: { calls: [], modelUsed: null, modelResolved: null }, newsAnswer: async () => newsOutcome(INITIAL_STATE, planNews("BTC 2026-10-27 21:15 WIB"), null, true) });
    expect(noImage.outcome?.content.follow_up).toBeNull();
    expect(model).not.toHaveBeenCalled();
  });
});
