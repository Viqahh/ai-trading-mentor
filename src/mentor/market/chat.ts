import { TutorDraft, type LearningState } from "../contracts/turn";
import type { Outcome } from "../core/state";
import { activity, analyze, rankActivity, RULES, type Activity, type Analysis } from "./analysis";
import { getSnapshot, instrumentOf, replayClock, WATCHLIST, type MarketDeps, type Tf } from "./data";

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
  // REPLAY: each instrument is judged at its own recorded fetch time, so the original timestamps keep their meaning.
  const clock = (sym: string) => (deps.cfg.replay ? replayClock(deps.cfg.replay, sym) ?? now : now);
  const at = (sym: string): MarketDeps => (deps.cfg.replay ? { ...deps, now: () => clock(sym) } : deps);
  if (req.kind === "UNSUPPORTED") return { ...base, analyses: [] };
  if (req.kind === "ACTIVE") {
    const snaps = await Promise.all(WATCHLIST.map((i) => getSnapshot(i.symbol, "H1", at(i.symbol))));
    return { ...base, analyses: [], active: rankActivity(snaps.map((s) => activity(s, analyze(s, clock(s.instrument))))) };
  }
  const snaps = await Promise.all(req.instruments.map((s) => getSnapshot(s, req.timeframe, at(s))));
  return { ...base, analyses: snaps.map((s) => analyze(s, clock(s.instrument))) };
}

const f = (x: number | null | undefined, d: number) => (x === null || x === undefined ? "–" : x.toFixed(d));
const PRICE_TYPE = { LAST_TRADE: "harga transaksi terakhir", PROVIDER_LAST: "harga terakhir agregat provider (bukan bid/ask)" };
export const sourceLine = (a: Analysis) => `${a.replay ? `REPLAY rekaman ${a.replay.slice(0, 16).replace("T", " ")} UTC · ` : ""}${a.mock ? "DEMO data tiruan · " : ""}${a.venue}`;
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
  const replay = p.analyses.some((a) => a.replay) || [...(p.active?.crypto ?? []), ...(p.active?.fx_metal ?? [])].some((a) => a.replay);
  const mock = p.analyses.some((a) => a.mock) || [...(p.active?.crypto ?? []), ...(p.active?.fx_metal ?? [])].some((a) => a.mock);
  return { status: "COMPLETED", next, content: { mode: "QUESTION", assessment: null, sections, follow_up: null,
    evidence_refs: p.analyses.map((a) => `market:${a.snapshot_id}`),
    uncertainties: [...(p.request.kind === "UNSUPPORTED" ? [] : [DISCLAIMER]), ...(mock ? ["Data DEMO tiruan untuk uji lokal, bukan harga market nyata."] : []),
      ...(replay ? ["Data REPLAY: respons provider nyata yang direkam lalu diputar ulang offline dengan timestamp asli; bukan harga saat ini."] : []),
      "Widget TradingView hanya tampilan; mentor tidak membacanya."] } };
}

export function activeText(x: NonNullable<MarketPayload["active"]>) {
  const c = x.crypto.filter((a) => a.relative_volume !== null), fx = x.fx_metal.filter((a) => a.move_atr !== null);
  const cr = c.length ? `Crypto (Binance, volume relatif 24 jam vs rata-rata hari sebelumnya): ${c.map((a) => `${a.instrument} ${a.relative_volume!.toFixed(2)}×`).join(", ")}.` : "Crypto: data volume belum cukup.";
  const fr = fx.length ? `Forex/metals (gerak 24 jam dibagi ATR14 H1; tanpa volume karena tidak ada volume terpusat): ${fx.map((a) => `${a.instrument} ${a.move_atr!.toFixed(2)} ATR`).join(", ")}.` : "Forex/metals: data belum cukup.";
  return `Peringkat hanya dari 7 aset watchlist, per kelompok, bukan pemindaian seluruh pasar. ${cr} ${fr} "Ramai diberitakan" adalah kategori terpisah dari pencarian berita.`;
}

// ---------- optional AI explanation ----------

export const MARKET_PROMPT_VERSION = "market-s2"; // s2: qualitative only, levels stay in the server card (review c3f9c91)
const SYSTEM = `Kamu mentor belajar trading. Jelaskan dalam bahasa Indonesia, maksimal 120 kata, MENGAPA aturan server menghasilkan hasil di DATA.
Jangan menulis angka apa pun: harga, entry, SL, TP, RR, nilai indikator, waktu, persentase atau probabilitas. Level persis sudah ditampilkan di kartu; cukup rujuk "lihat kartu". Nama indikator (EMA20, EMA50, ATR14) dan timeframe (M15, H1) boleh.
Arah hanya "side" instrumen itu pada DATA. Saat membandingkan, sebut nama instrumen di setiap kalimat yang menyebut arah, dan jangan menukar arah antarinstrumen. Bila side WAIT jangan menyarankan buy/sell.
Tulis JSON sesuai schema: turn_intent "NEW_QUESTION", assessment null, follow_up null, annotation_proposals [], context_ids [] di setiap section. Section hanya SUMMARY, SCENARIO atau INVALIDATION; setiap section mencantumkan evidence_refs berisi ref snapshot yang dibahas (mis. "market:mkt_…").
Ini contoh belajar, bukan sinyal atau saran. Jangan mengklaim membaca widget TradingView, harga live, atau berita. Bila status bukan FRESH, sebutkan keterbatasannya.`;

const NO_DIGITS = (t: string) => t.replace(/\d+(?:[.,:]\d+)*/g, "[lihat kartu]");
export function buildMarketPrompt(message: string, p: MarketPayload) {
  return { system: SYSTEM, input: JSON.stringify({ DATA: { user_message: message, rules: p.rules, snapshots: p.analyses.map((a) => ({ ref: `market:${a.snapshot_id}`,
    instrument: a.instrument, name: instrumentOf(a.instrument)?.name ?? a.instrument, timeframe: a.timeframe, source: sourceLine(a), status: a.status, status_reason: NO_DIGITS(a.status_reason),
    trend: a.trend, has_support: Boolean(a.support), has_resistance: Boolean(a.resistance), side: a.scenario.side,
    reasons: a.scenario.reasons.map(NO_DIGITS), invalidation: a.scenario.invalidation.map(NO_DIGITS) })) } }) };
}

const NUMBER = /\d+(?:[.,:]\d+)*/g;
const NAMES = /\b(?:EMA\s?(?:20|50)|ATR\s?14|M15|H1)\b/gi; // indicator and timeframe names, not values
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
    // Qualitative only: after indicator/timeframe names, any number left (level, indicator value, time, %) is refused.
    for (const n of s.text.replace(NAMES, " ").match(NUMBER) ?? []) errors.push(`Angka ${n} tidak boleh ditulis; level hanya di kartu server`);
    if (/%|\b(?:probabilitas|peluang|win ?rate|akurasi|confidence|keyakinan)\b/i.test(strip(s.text, "probabilitas|peluang|win ?rate|confidence"))) errors.push("Tanpa persentase, probabilitas atau win rate");
    if (/\b(?:pasti|dijamin|guaranteed|tanpa risiko)\b/i.test(strip(s.text, "pasti|dijamin"))) errors.push("Jangan menjanjikan hasil");
    if (/tradingview/i.test(s.text) && !new RegExp(`${NEG}(?:membaca|dibaca)`, "i").test(s.text)) errors.push("Jangan mengklaim membaca widget TradingView");
    if (/\b(?:live|real[- ]?time)\b/i.test(strip(s.text, "live|real[- ]?time"))) errors.push("Jangan mengklaim harga live");
    // Identity + side per sentence: instruments named must be cited; a side word must be the side of EVERY instrument the
    // sentence is about (named ones, else all cited), so a comparison cannot move BUY from gold to silver.
    const citedSet = new Set(sources.map((a) => a.instrument));
    for (const sentence of s.text.split(/(?<=[.!?;])\s+/)) {
      const named = instrumentsIn(sentence);
      for (const x of named) if (!citedSet.has(x)) errors.push(`${x} disebut tetapi snapshotnya tidak dicantumkan`);
      const about = named.length ? sources.filter((a) => named.includes(a.instrument)) : sources;
      if (!about.length) continue;
      const all = (side: string) => about.every((a) => a.scenario.side === side);
      if (BUY.test(strip(sentence, "buy|beli|long")) && !all("BUY")) errors.push("Arah BUY tidak sesuai snapshot instrumen yang dibahas");
      if (SELL.test(strip(sentence, "sell|jual|short")) && !all("SELL")) errors.push("Arah SELL tidak sesuai snapshot instrumen yang dibahas");
      if (/\bWAIT\b/.test(sentence) && !all("WAIT")) errors.push("WAIT tidak sesuai snapshot instrumen yang dibahas");
    }
    if (/https?:\/\/|\bmarket:mkt_/i.test(s.text)) errors.push("Ref/URL hanya di evidence_refs");
  }
  const words = [...d.sections.map((s) => s.text), ...d.uncertainties].join(" ").split(/\s+/).filter(Boolean).length;
  if (words > 200) errors.push(`Penjelasan ${words} kata terlalu panjang`);
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, outcome: { ...base, content: { ...base.content, sections: d.sections.map((s) => ({ ...s, context_ids: [] })),
    uncertainties: [...d.uncertainties, ...base.content.uncertainties] } } };
}
