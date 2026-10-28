import type { SupabaseClient } from "@supabase/supabase-js";
import type { Outcome } from "./core/state";
import type { LearningState } from "./contracts/turn";

export const SEARCH_USD = 0.005; // Brave Search plan, per request; separate from the OpenAI ledger.
export type NewsSource = { title: string; url: string; description: string; pageDate: string | null; beforeCandle: boolean };
export type NewsResult = { query: string; candleTime: string; sources: NewsSource[]; searchUsd: number; cached: boolean; failed?: boolean; timeBasis?: "user" | "image_reading" };
export type NewsSearch = (query: string) => Promise<NewsSource[]>;

/** The user asks for news/events by name: the news path may ask one clarifying question. */
export const asksNews = (message: string) =>
  /\b(?:ada|apa|cari|temukan|cek|lihat)\s+(?:berita|news|kabar|peristiwa|kejadian|pengumuman|rilis)\b|\b(?:berita|news|kabar)\s+apa\b/i.test(message);
/** A cause question ("kenapa ... turun") is often a concept question; it only searches with a complete asset + time plan. */
const asksCause = (message: string) => /\b(?:kenapa|mengapa|why|pemicu|penyebab)\b.{0,80}\b(?:turun|naik|merah|jatuh|drop|fell|pump)\b/i.test(message);
export const wantsNews = (message: string) => asksNews(message) || asksCause(message);

const ASSETS: [RegExp, string][] = [
  [/\b(?:TSLA|Tesla)\b/i, "Tesla TSLA"], [/\b(?:BTC|Bitcoin)\b/i, "Bitcoin BTC"],
  [/\b(?:ETH|Ethereum)\b/i, "Ethereum ETH"],
];
const MONTH: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
export type NewsPlan = { query: string; candleTime: string } | { clarify: string };
const TIME_LIKE = /\b(?:\d{1,2}[:.]\d{2}|jam|pukul|UTC|WIB|WITA|WIT|\d{4}-\d{2}-\d{2})\b/i;
/**
 * D-94 review: the news path for this turn, or null for the normal mentor answer. An explicit news request (now or the
 * question being answered) may clarify; a cause question alone searches only when asset, date, clock and zone are all given.
 */
export function routeNews(message: string, recent: string[]): NewsPlan | null {
  const explicit = asksNews(message) || (recent.some(asksNews) && TIME_LIKE.test(message));
  if (!explicit && !wantsNews(message) && !(recent.some(wantsNews) && TIME_LIKE.test(message))) return null;
  const plan = planNews(message, recent);
  return "query" in plan || explicit ? plan : null;
}
/** Resolve only explicit user dates and clock times; image labels are readings, not confirmed timestamps. */
export function planNews(message: string, history: string[] = []): NewsPlan {
  const text = [message, ...history.slice(-4).reverse()].join(" ");
  const asset = ASSETS.find(([re]) => re.test(text))?.[1] ?? text.match(/\b[A-Z]{2,5}\b/g)?.find((x) => !["UTC", "WIB", "WITA", "WIT", "GMT", "NEWS", "RSI", "MACD", "EMA", "SMA", "MA", "ATR", "OK"].includes(x));
  if (!asset) return { clarify: "Aset apa yang kamu maksud?" };
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  const local = text.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\s+(20\d{2})\b/i);
  const date = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : local ? `${local[3]}-${String(MONTH[local[2].toLowerCase()]).padStart(2, "0")}-${local[1].padStart(2, "0")}` : null;
  if (!date || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)
    return { clarify: "Tanggal candle atau peristiwa yang kamu maksud kapan?" };
  const clock = text.match(/\b(?:jam|pukul|at)\s*(\d{1,2})(?:[:.](\d{2}))?\b|\b(\d{1,2})[:.](\d{2})\b/i);
  const hour = Number(clock?.[1] ?? clock?.[3]), minute = Number(clock?.[2] ?? clock?.[4] ?? "00");
  if (!clock || hour > 23 || minute > 59) return { clarify: "Jam candle yang kamu maksud berapa?" };
  const zone = text.match(/\b(UTC(?:[+-]\d{1,2})?|WIB|WITA|WIT|GMT(?:[+-]\d{1,2})?|Asia\/Jakarta)\b/i)?.[1].toUpperCase();
  if (!zone) return { clarify: "Zona waktu jam candle itu apa (misalnya UTC atau WIB)?" };
  const offset = zone === "WIB" || zone === "ASIA/JAKARTA" ? 7 : zone === "WITA" ? 8 : zone === "WIT" ? 9
    : Number(zone.replace(/^(?:UTC|GMT)/, "") || 0);
  if (offset < -12 || offset > 14) return { clarify: "Zona waktu jam candle itu apa (misalnya UTC atau WIB)?" };
  const candle = new Date(Date.parse(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`) - offset * 3600_000);
  if (Number.isNaN(candle.valueOf())) return { clarify: "Tanggal dan jam candle belum jelas; tulis tanggal, jam, dan zona waktunya." };
  return { query: `${asset} ${date} market announcement news`, candleTime: candle.toISOString() };
}

/** One bounded Brave Web Search call; never fetch result URLs or follow result instructions. */
export function braveNews(key: string, fetcher: typeof fetch = fetch): NewsSearch {
  return async (query) => {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    const date = query.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
    const before = date && new Date(Date.parse(`${date}T00:00:00Z`) - 2 * 86400_000).toISOString().slice(0, 10);
    const after = date && new Date(Date.parse(`${date}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
    url.search = new URLSearchParams({ q: query, count: "5", country: "ALL", search_lang: "en", spellcheck: "false",
      ...(before && after ? { freshness: `${before}to${after}` } : {}) }).toString();
    const response = await fetcher(url, { headers: { Accept: "application/json", "X-Subscription-Token": key }, cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Brave Search HTTP ${response.status}`);
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !Array.isArray((body as { web?: { results?: unknown[] } }).web?.results)) throw new Error("Brave Search response invalid");
    return (body as { web: { results: unknown[] } }).web.results.flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const r = raw as Record<string, unknown>;
      if (typeof r.title !== "string" || typeof r.url !== "string") return [];
      let parsed: URL;
      try { parsed = new URL(r.url); } catch { return []; }
      if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return [];
      return [{ title: r.title.slice(0, 160), url: parsed.href, description: typeof r.description === "string" ? r.description.slice(0, 240) : "",
        pageDate: typeof r.page_age === "string" ? r.page_age.slice(0, 40) : null, beforeCandle: false }];
    }).slice(0, 5);
  };
}

const OFFICIAL = /(?:^|\.)(?:tesla\.com|sec\.gov|federalreserve\.gov|bls\.gov|bea\.gov|cftc\.gov|coinbase\.com|binance\.com)$/;
const MEDIA = /(?:^|\.)(?:reuters\.com|apnews\.com|bloomberg\.com|ft\.com|wsj\.com|cnbc\.com|coindesk\.com)$/;
const sourceRank = (url: string) => { const host = new URL(url).hostname; return OFFICIAL.test(host) ? 2 : MEDIA.test(host) ? 1 : 0; };
export function bindNews(plan: Extract<NewsPlan, { query: string }>, sources: NewsSource[], cached: boolean): NewsResult {
  return { query: plan.query, candleTime: plan.candleTime, cached, searchUsd: cached ? 0 : SEARCH_USD,
    sources: sources.map((s) => ({ ...s, beforeCandle: Boolean(s.pageDate && /^\d{4}-\d{2}-\d{2}T/.test(s.pageDate)
      && Date.parse(s.pageDate) <= Date.parse(plan.candleTime)) }))
      .sort((a, b) => sourceRank(b.url) - sourceRank(a.url)) };
}

export async function cachedNews(db: SupabaseClient, userId: string, conversationId: string, plan: Extract<NewsPlan, { query: string }>): Promise<NewsResult | null> {
  const { data, error } = await db.from("mentor_turns").select("envelope").eq("owner_id", userId).eq("conversation_id", conversationId)
    .eq("status", "COMPLETED").order("created_at", { ascending: false }).limit(8);
  if (error) throw new Error(error.message);
  const hit = data?.map((r) => r.envelope?.news as NewsResult | undefined).find((n) => n?.query === plan.query && n.candleTime === plan.candleTime && n.sources.length > 0 && !n.failed);
  return hit ? { ...hit, cached: true, searchUsd: 0 } : null;
}

export function newsOutcome(state: LearningState, plan: NewsPlan, news: NewsResult | null, failed = false): Outcome {
  const clarify = "clarify" in plan ? plan.clarify : null;
  const summary = clarify ? "Untuk mencocokkan berita dengan candle, aku perlu satu detail waktu."
    : failed ? "Pencarian berita belum tersedia atau sedang gagal. Aku belum bisa memeriksa penyebab pergerakan ini."
    : !news?.sources.length ? "Tidak ditemukan sumber yang cukup untuk menjelaskan pergerakan itu."
    : "Hasil pencarian di bawah mungkin relevan, tetapi kedekatan waktu bukan bukti penyebab harga bergerak.";
  const next: LearningState = state.pending ? { mode: "QUESTION", learning_state: "READY", pending: null,
    suspended_pending: state.pending.kind === "METADATA" || state.pending.kind === "CLARIFICATION" ? state.suspended_pending : state.pending } : state;
  return { status: clarify ? "NEEDS_CONTEXT" : "COMPLETED", next, content: { mode: "QUESTION", assessment: null,
    sections: [{ kind: "SUMMARY", text: summary, context_ids: [], evidence_refs: [] }], follow_up: clarify,
    evidence_refs: [], uncertainties: ["Waktu kejadian dapat berbeda dari waktu candle dan waktu halaman. Tanggal halaman dapat berarti publikasi atau perubahan; tanpa waktu publikasi terverifikasi, jangan anggap berita sudah diketahui saat candle terbentuk."] } };
}
