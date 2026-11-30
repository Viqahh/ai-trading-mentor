import { TutorDraft, type LearningState } from "../contracts/turn";
import type { Outcome } from "../core/state";
import { numberKey } from "../news";
import { activity, analyze, rankActivity, RULES, type Activity, type Analysis } from "./analysis";
import { getSnapshot, WATCHLIST, type MarketDeps, type Tf } from "./data";

// D-99 chat path for prices, technical scenarios and active assets. Deterministic first: the card and its text are built
// from the server snapshot without a model. A model explains only when asked, quoting numbers of that snapshot only.

export type MarketRequest = { kind: "VIEW" | "COMPARE" | "ACTIVE" | "UNSUPPORTED"; instruments: string[]; timeframe: Tf; explain: boolean; asked?: string };
export type MarketPayload = { request: MarketRequest; analyses: Analysis[]; active?: { crypto: Activity[]; fx_metal: Activity[] }; generated_at: string; rules: string };

const ALIASES: [string, RegExp][] = [
  ["XAU/USD", /\b(?:xau(?:\s*\/?\s*usd)?|gold|emas)\b/i], ["XAG/USD", /\b(?:xag(?:\s*\/?\s*usd)?|silver|perak)\b/i],
  ["EUR/USD", /\b(?:eur\s*\/?\s*usd|euro)\b/i], ["GBP/USD", /\b(?:gbp\s*\/?\s*usd|pound|cable)\b/i], ["USD/JPY", /\b(?:usd\s*\/?\s*jpy|yen)\b/i],
  ["BTC/USDT", /\b(?:btc(?:\s*\/?\s*usdt?)?|bitcoin)\b/i], ["ETH/USDT", /\b(?:eth(?:\s*\/?\s*usdt?)?|ethereum)\b/i],
];
const OUTSIDE = /\b(?:oil|minyak|wti|brent|nasdaq|s&p|sp500|dow|saham|stock|solana|sol|xrp|doge\w*|bnb|aud\s*\/?\s*usd|nzd|usd\s*\/?\s*chf|usd\s*\/?\s*cad|eur\s*\/?\s*jpy|gbp\s*\/?\s*jpy)\b/i;
const ID_MARKET = /\b(?:ihsg|idx|bei|bbca|bbri|bmri|tlkm|asii|saham indonesia)\b/i;
const NEWS = /\b(?:berita|news|kabar|sentimen|fundamental|penyebab|pemicu)\b|\b(?:kenapa|mengapa|why)\b.{0,60}\b(?:naik|turun|jatuh|anjlok|melonjak|drop|pump|dump|crash)\b/i;
const CONCEPT = /\b(?:apa itu|apa yang dimaksud|apa arti|artinya apa|definisi|cara menghitung|bagaimana cara|rumus|maksudnya|konsep|cara membaca|belajar)\b/i;
const SCENARIO = /\b(?:skenario|setup|entry|sl|tp|stop ?loss|take ?profit|target|rr|risk ?reward|level)\b|\bsl\s*\/?\s*tp/i;
const NOW = /\b(?:sekarang|saat ini|terkini|bagaimana|gimana|harga|kondisi|analisa|analisis|teknikal|tren|trend|posisi)\b/i;
const ACTIVE = /\b(?:aset|asset|pair|instrumen)\b.{0,40}\b(?:aktif|ramai|bergerak|volatil)\b|\bpaling (?:aktif|bergerak|volatil)\b|\bmost active\b/i;
const COMPARE = /\b(?:banding\w*|perbandingan|versus|vs|dibanding)\b/i;
const EXPLAIN = /\b(?:kenapa|mengapa|jelaskan|alasan\w*|why|maksud)\b/i;
const FOLLOW = /\b(?:itu|tadi|nya|tersebut|kalau|gimana dengan|bagaimana dengan|yang sama)\b|-nya\b/i;

export const instrumentsIn = (m: string) => ALIASES.filter(([, re]) => re.test(m)).map(([s]) => s);
export const timeframeIn = (m: string): Tf | null => (/\b(?:m15|15m|15\s*menit|15\s*min)\b/i.test(m) ? "M15" : /\b(?:h1|1h|1\s*jam|hourly)\b/i.test(m) ? "H1" : null);

/**
 * null = not a market question (concept questions, news/cause questions and everything else keep their own path).
 * prior = the immediately preceding market turn; inherited only when this message still points at it (scenario words,
 * a timeframe alone, or a reference word) and names no instrument itself. Anything the user writes explicitly wins.
 */
export function routeMarket(message: string, prior: MarketRequest | null = null): MarketRequest | null {
  const m = message.trim(), named = instrumentsIn(m), tf = timeframeIn(m), explain = EXPLAIN.test(m);
  if (!m || NEWS.test(m)) return null;
  if (CONCEPT.test(m) && !SCENARIO.test(m.replace(CONCEPT, "")) || CONCEPT.test(m) && !named.length) return null;
  if (ACTIVE.test(m)) return { kind: "ACTIVE", instruments: [], timeframe: "H1", explain };
  // Indonesian index/stocks: no licensed timestamped feed here. Prices/levels → honest refusal; anything else → the news path.
  if (!named.length && ID_MARKET.test(m)) return SCENARIO.test(m) || /\bharga\b/i.test(m) ? { kind: "UNSUPPORTED", instruments: [], timeframe: tf ?? "H1", explain: false, asked: m.match(ID_MARKET)![0].toUpperCase() } : null;
  if (!named.length && OUTSIDE.test(m) && (SCENARIO.test(m) || /\bharga\b/i.test(m))) return { kind: "UNSUPPORTED", instruments: [], timeframe: tf ?? "H1", explain: false, asked: m.match(OUTSIDE)![0] };
  if (named.length >= 2 && COMPARE.test(m)) return { kind: "COMPARE", instruments: named.slice(0, 2), timeframe: tf ?? prior?.timeframe ?? "H1", explain };
  const follows = Boolean(prior && prior.kind !== "UNSUPPORTED" && FOLLOW.test(m));
  if (named.length) return NOW.test(m) || SCENARIO.test(m) || tf || follows ? { kind: "VIEW", instruments: [named[0]], timeframe: tf ?? (follows ? prior!.timeframe : "H1"), explain } : null;
  if (prior && prior.kind !== "UNSUPPORTED" && prior.instruments.length && (SCENARIO.test(m) || FOLLOW.test(m) || (tf && m.length < 40)))
    return { kind: prior.kind === "ACTIVE" ? "VIEW" : prior.kind, instruments: prior.instruments, timeframe: tf ?? prior.timeframe, explain };
  return null;
}

export async function marketPayload(req: MarketRequest, deps: MarketDeps): Promise<MarketPayload> {
  const now = (deps.now ?? Date.now)();
  const base = { request: req, generated_at: new Date(now).toISOString(), rules: RULES.version };
  if (req.kind === "UNSUPPORTED") return { ...base, analyses: [] };
  if (req.kind === "ACTIVE") {
    const snaps = await Promise.all(WATCHLIST.map((i) => getSnapshot(i.symbol, "H1", deps)));
    return { ...base, analyses: [], active: rankActivity(snaps.map((s) => activity(s, analyze(s, now)))) };
  }
  const snaps = await Promise.all(req.instruments.map((s) => getSnapshot(s, req.timeframe, deps)));
  return { ...base, analyses: snaps.map((s) => analyze(s, now)) };
}

const f = (x: number | null | undefined, d: number) => (x === null || x === undefined ? "–" : x.toFixed(d));
const PRICE_TYPE = { LAST_TRADE: "harga transaksi terakhir", PROVIDER_LAST: "harga terakhir agregat provider (bukan bid/ask)" };
export const sourceLine = (a: Analysis) => `${a.mock ? "DEMO data tiruan · " : ""}${a.venue}`;
function viewText(a: Analysis) {
  const d = a.digits, q = a.quote, hm = (t: string | null) => (t ? `${t.slice(0, 16).replace("T", " ")} UTC` : "–");
  const price = q ? `${a.instrument} ${f(q.price, d)} ${a.currency} (${PRICE_TYPE[q.price_type]}, ${hm(q.market_time)}; ${sourceLine(a)})` : `${a.instrument}: harga belum tersedia (${sourceLine(a)})`;
  const state = a.status === "FRESH" ? "" : ` Status data: ${a.status} — ${a.status_reason}`;
  const tr = a.trend && a.indicators ? ` Pada ${a.timeframe}, tren ${a.trend === "UP" ? "naik" : a.trend === "DOWN" ? "turun" : "belum jelas"} (EMA20 ${f(a.indicators.ema20, d)}, EMA50 ${f(a.indicators.ema50, d)}, ATR14 ${f(a.indicators.atr14, d)}; candle tertutup ${hm(a.last_closed_at)}).` : "";
  const s = a.scenario, sc = s.side === "WAIT" ? `Skenario ${a.timeframe}: WAIT. ${s.reasons[0]}`
    : `Skenario edukatif ${s.side} ${a.timeframe}: entry ${f(s.entry, d)}, SL ${f(s.sl, d)}, TP ${f(s.tp, d)}, RR ${f(s.rr, 2)}; berlaku sampai ${hm(s.valid_until)}.`;
  return { price: `${price}.${state}${tr}`, scenario: sc };
}
const DISCLAIMER = "Skenario dihitung server dari aturan tetap pada candle tertutup; ini contoh belajar, bukan sinyal, rekomendasi, atau jaminan hasil. Tidak ada order, koneksi broker, atau ukuran posisi.";

/** The deterministic answer: the card carries every number, the text repeats them from the same analysis. */
export function marketOutcome(state: LearningState, p: MarketPayload): Outcome {
  const sec = (kind: "SUMMARY" | "SCENARIO" | "INVALIDATION" | "OBSERVATION", text: string, refs: string[] = []) => ({ kind, text, context_ids: [], evidence_refs: refs });
  const sections = p.request.kind === "UNSUPPORTED"
    ? [sec("SUMMARY", /^(?:IHSG|IDX|BEI|BBCA|BBRI|BMRI|TLKM|ASII|SAHAM INDONESIA)$/.test(p.request.asked ?? "")
      ? `Harga dan analisis teknikal ${p.request.asked} belum tersedia: aplikasi ini belum punya feed harga saham Indonesia yang berizin dan bertimestamp, dan IHSG/saham BEI tidak termasuk watchlist MVP. Kamu tetap bisa menanyakan berita atau pengumuman terbarunya.`
      : `${p.request.asked} tidak ada di watchlist MVP (${WATCHLIST.map((i) => i.symbol).join(", ")}), jadi harga dan skenarionya tidak tersedia. Berita atau screenshot bukan pengganti feed harga.`)]
    : p.active ? [sec("SUMMARY", activeText(p.active))]
    : p.analyses.flatMap((a) => { const t = viewText(a), r = [`market:${a.snapshot_id}`];
      return [sec("SUMMARY", t.price, r), sec("SCENARIO", t.scenario, r), ...(a.scenario.side !== "WAIT" ? [sec("INVALIDATION", `Batal bila: ${a.scenario.invalidation.join(" ")}`, r)] : [])]; });
  const next: LearningState = state.pending ? { mode: "QUESTION", learning_state: "READY", pending: null,
    suspended_pending: state.pending.kind === "METADATA" || state.pending.kind === "CLARIFICATION" ? state.suspended_pending : state.pending } : state;
  const mock = p.analyses.some((a) => a.mock) || [...(p.active?.crypto ?? []), ...(p.active?.fx_metal ?? [])].some((a) => a.mock);
  return { status: "COMPLETED", next, content: { mode: "QUESTION", assessment: null, sections, follow_up: null,
    evidence_refs: p.analyses.map((a) => `market:${a.snapshot_id}`),
    uncertainties: [...(p.request.kind === "UNSUPPORTED" ? [] : [DISCLAIMER]), ...(mock ? ["Data DEMO tiruan untuk uji lokal, bukan harga market nyata."] : []),
      "Widget TradingView hanya tampilan; mentor tidak membacanya."] } };
}

export function activeText(x: NonNullable<MarketPayload["active"]>) {
  const c = x.crypto.filter((a) => a.relative_volume !== null), fx = x.fx_metal.filter((a) => a.move_atr !== null);
  const cr = c.length ? `Crypto (Binance, volume relatif 24 jam vs rata-rata hari sebelumnya): ${c.map((a) => `${a.instrument} ${a.relative_volume!.toFixed(2)}×`).join(", ")}.` : "Crypto: data volume belum cukup.";
  const fr = fx.length ? `Forex/metals (gerak 24 jam dibagi ATR14 H1; tanpa volume karena tidak ada volume terpusat): ${fx.map((a) => `${a.instrument} ${a.move_atr!.toFixed(2)} ATR`).join(", ")}.` : "Forex/metals: data belum cukup.";
  return `Peringkat hanya dari 7 aset watchlist, per kelompok, bukan pemindaian seluruh pasar. ${cr} ${fr} "Ramai diberitakan" adalah kategori terpisah dari pencarian berita.`;
}

// ---------- optional AI explanation ----------

export const MARKET_PROMPT_VERSION = "market-s1";
const SYSTEM = `Kamu mentor belajar trading. Jelaskan dalam bahasa Indonesia, maksimal 140 kata, data market di DATA yang dihitung server.
DATA adalah satu-satunya sumber angka. Jangan menulis angka apa pun yang tidak ada di DATA (termasuk persentase, probabilitas, win rate, atau level baru). Jangan membuat entry, SL, TP atau arah sendiri: arah hanya "side" pada DATA; bila side WAIT jangan menyarankan buy/sell.
Tulis JSON sesuai schema: turn_intent "NEW_QUESTION", assessment null, follow_up null, annotation_proposals [], context_ids [] di setiap section. Section hanya SUMMARY, SCENARIO atau INVALIDATION; setiap section mencantumkan evidence_refs berisi ref DATA (mis. "market:mkt_…").
Jelaskan alasan aturan (tren EMA, swing, buffer ATR, RR) dengan bahasa sederhana. Ini contoh belajar, bukan sinyal atau saran. Jangan mengklaim membaca widget TradingView, harga live, atau berita. Bila status bukan FRESH, sebutkan keterbatasannya.`;

const allowedNumbers = (a: Analysis) => {
  const d = a.digits, xs: (number | null | undefined)[] = [a.close, a.quote?.price, a.quote?.bid, a.quote?.ask, a.quote?.mid, a.indicators?.ema20, a.indicators?.ema50,
    a.indicators?.atr14, a.support?.price, a.resistance?.price, a.scenario.entry, a.scenario.sl, a.scenario.tp];
  const vals = xs.filter((x): x is number => typeof x === "number").map((x) => x.toFixed(d));
  if (a.scenario.rr !== null) vals.push(a.scenario.rr.toFixed(2));
  if (a.indicators) vals.push((RULES.nearAtr * a.indicators.atr14).toFixed(d), (RULES.slBufferAtr * a.indicators.atr14).toFixed(d), (RULES.maxQuoteDriftAtr * a.indicators.atr14).toFixed(d));
  const times = [a.last_closed_at, a.quote?.market_time, a.scenario.valid_until].flatMap((t) => (t ? [t.slice(0, 10), t.slice(11, 16), ...t.slice(0, 10).split("-")] : []));
  const rules = [RULES.emaFast, RULES.emaSlow, RULES.atr, RULES.slopeLookback, RULES.supportLookback, RULES.swingLookback, RULES.nearAtr, RULES.slBufferAtr, RULES.minRr, RULES.maxQuoteDriftAtr, RULES.validCandles, 15, 1];
  return new Set([...vals, ...times, ...rules.map(String), ...a.instrument.match(/\d+/g) ?? []].map(numberKey));
};

export function buildMarketPrompt(message: string, p: MarketPayload) {
  return { system: SYSTEM, input: JSON.stringify({ DATA: { user_message: message, rules: p.rules, snapshots: p.analyses.map((a) => ({ ref: `market:${a.snapshot_id}`,
    instrument: a.instrument, timeframe: a.timeframe, source: sourceLine(a), status: a.status, status_reason: a.status_reason, last_closed_utc: a.last_closed_at,
    quote: a.quote && { price: a.quote.price.toFixed(a.digits), type: a.quote.price_type, time_utc: a.quote.market_time },
    indicators: a.indicators && { ema20: a.indicators.ema20.toFixed(a.digits), ema50: a.indicators.ema50.toFixed(a.digits), atr14: a.indicators.atr14.toFixed(a.digits) },
    trend: a.trend, support: a.support?.price.toFixed(a.digits) ?? null, resistance: a.resistance?.price.toFixed(a.digits) ?? null,
    scenario: { side: a.scenario.side, entry: a.scenario.entry?.toFixed(a.digits) ?? null, sl: a.scenario.sl?.toFixed(a.digits) ?? null, tp: a.scenario.tp?.toFixed(a.digits) ?? null,
      rr: a.scenario.rr?.toFixed(2) ?? null, valid_until_utc: a.scenario.valid_until, reasons: a.scenario.reasons, invalidation: a.scenario.invalidation } })) } }) };
}

const NUMBER = /\d+(?:[.,:]\d+)*/g;
const NEG = String.raw`(?:tidak|belum|bukan|tanpa|jangan)\s+(?:\S+\s+){0,4}?`;
const BUY = /\b(?:buy|beli|long)\b/i, SELL = /\b(?:sell|jual|short)\b/i;
const strip = (t: string, w: string) => t.replace(new RegExp(`\\b${NEG}(?:${w})\\b`, "gi"), "");
/** Primary and repair alike. Numbers, side and refs must match the snapshot each section cites; otherwise the caller keeps the deterministic text. */
export function checkMarketDraft(text: string, p: MarketPayload, base: Outcome): { ok: true; outcome: Outcome } | { ok: false; errors: string[] } {
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { ok: false, errors: ["Output bukan JSON valid"] }; }
  const parsed = TutorDraft.safeParse(json);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const d = parsed.data, errors: string[] = [], byRef = new Map(p.analyses.map((a) => [`market:${a.snapshot_id}`, a]));
  if (!d.sections.length) errors.push("section wajib ada");
  if (d.follow_up) errors.push("follow_up harus null");
  if (d.annotation_proposals.length) errors.push("annotation_proposals harus kosong");
  for (const s of [...d.sections, ...d.uncertainties.map((t) => ({ kind: "SUMMARY" as const, text: t, evidence_refs: [] as string[], context_ids: [] }))]) {
    if (!["SUMMARY", "SCENARIO", "INVALIDATION"].includes(s.kind)) errors.push(`section ${s.kind} tidak diizinkan`);
    if (s.context_ids.length) errors.push("context_ids harus kosong");
    const cited = s.evidence_refs.map((r) => byRef.get(r));
    if (cited.some((x) => !x)) errors.push("evidence_ref tidak dikenal");
    const sources = (cited.length ? cited : p.analyses).filter((x): x is Analysis => Boolean(x)); // uncertainties: any snapshot of this turn
    if (d.sections.includes(s as never) && !s.evidence_refs.length) errors.push("section wajib cite snapshot market");
    const ok = new Set(sources.flatMap((a) => [...allowedNumbers(a)]));
    for (const n of s.text.match(NUMBER) ?? []) if (!ok.has(numberKey(n))) errors.push(`Angka ${n} tidak ada di snapshot yang dicantumkan`);
    if (/%|\b(?:probabilitas|peluang|win ?rate|akurasi|confidence|keyakinan)\b/i.test(strip(s.text, "probabilitas|peluang|win ?rate|confidence"))) errors.push("Tanpa persentase, probabilitas atau win rate");
    if (/\b(?:pasti|dijamin|guaranteed|tanpa risiko)\b/i.test(strip(s.text, "pasti|dijamin"))) errors.push("Jangan menjanjikan hasil");
    if (/tradingview/i.test(s.text) && !new RegExp(`${NEG}(?:membaca|dibaca)`, "i").test(s.text)) errors.push("Jangan mengklaim membaca widget TradingView");
    if (/\b(?:live|real[- ]?time)\b/i.test(strip(s.text, "live|real[- ]?time"))) errors.push("Jangan mengklaim harga live");
    const sides = new Set(sources.map((a) => a.scenario.side));
    if (BUY.test(strip(s.text, "buy|beli|long")) && !sides.has("BUY")) errors.push("Arah BUY tidak sesuai snapshot");
    if (SELL.test(strip(s.text, "sell|jual|short")) && !sides.has("SELL")) errors.push("Arah SELL tidak sesuai snapshot");
    if (/https?:\/\/|\bmarket:mkt_/i.test(s.text)) errors.push("Ref/URL hanya di evidence_refs");
  }
  const words = [...d.sections.map((s) => s.text), ...d.uncertainties].join(" ").split(/\s+/).filter(Boolean).length;
  if (words > 200) errors.push(`Penjelasan ${words} kata terlalu panjang`);
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, outcome: { ...base, content: { ...base.content, sections: d.sections.map((s) => ({ ...s, context_ids: [] })),
    uncertainties: [...d.uncertainties, ...base.content.uncertainties] } } };
}
