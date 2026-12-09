import { TutorDraft, type LearningState } from "../contracts/turn";
import type { Preferences } from "../contracts/preferences";
import { styleLengthLines } from "../core/compile";
import type { Outcome } from "../core/state";
import { activity, analyze, rankActivity, RULES, type Activity, type Analysis } from "./analysis";
import { getSnapshot, inScope, instrumentOf, RELEASE_SCOPE, replayClock, supports, TF_LABEL, TFS, WATCHLIST, type MarketDeps, type Tf } from "./data";
const RELEASE_INSTRUMENTS = [...new Set(RELEASE_SCOPE.map((x) => x.split(":")[0]))];

// D-99 chat path for prices, technical scenarios and active assets. Deterministic first: the card and its text are built
// from the server snapshot without a model. A model explains only when asked, quoting numbers of that snapshot only.

/** CLARIFY: a follow-up that could mean several assets (after Aset aktif or a comparison): ask which one, never pick. */
export type MarketRequest = { kind: "VIEW" | "COMPARE" | "ACTIVE" | "UNSUPPORTED" | "CLARIFY"; instruments: string[]; timeframe: Tf; explain: boolean; asked?: string;
  /** an interval the user asked for that the app does not offer (e.g. "30 menit"); explained, never silently replaced */ badTf?: string };
/** `asked` marker: the server has market data but this account is not licensed for it (data permission is internal-only). */
export const INTERNAL_ONLY = "INTERNAL_ONLY";
export const INTERNAL_ONLY_TEXT = "Data market (harga, skenario, dan aset aktif) saat ini hanya tersedia untuk akun internal Luna AI, karena izin penyedia data baru mencakup penggunaan internal. Kamu tetap bisa bertanya konsep trading atau mengunggah chart untuk dibahas.";
export type MarketPayload = { request: MarketRequest; analyses: Analysis[]; active?: { crypto: Activity[]; fx_metal: Activity[] }; generated_at: string; rules: string };

const ALIASES: [string, RegExp][] = [
  ["XAU/USD", /\b(?:xau(?:\s*\/?\s*usd)?|gold|emas)\b/i], ["XAG/USD", /\b(?:xag(?:\s*\/?\s*usd)?|silver|perak)\b/i],
  ["EUR/USD", /\b(?:eur\s*\/?\s*usd|euro)\b/i], ["GBP/USD", /\b(?:gbp\s*\/?\s*usd|pound|cable)\b/i], ["USD/JPY", /\b(?:usd\s*\/?\s*jpy|yen)\b/i],
  ["BTC/USDT", /\b(?:btc(?:\s*\/?\s*usdt?)?|bitcoin)\b/i], ["ETH/USDT", /\b(?:eth(?:\s*\/?\s*usdt?)?|ethereum)\b/i],
];
const OUTSIDE = /\b(?:oil|minyak|wti|brent|nasdaq|s&p|sp500|dow|saham|stock|solana|sol|xrp|doge\w*|bnb|aud\s*\/?\s*usd|nzd|usd\s*\/?\s*chf|usd\s*\/?\s*cad|eur\s*\/?\s*jpy|gbp\s*\/?\s*jpy)\b/i;
const ID_MARKET = /\b(?:ihsg|idx|bei|bbca|bbri|bmri|tlkm|asii|saham indonesia)\b/i;
const NEWS = /\b(?:berita|diberitakan|pemberitaan|news|kabar|sentimen|fundamental|penyebab|pemicu)\b|\b(?:kenapa|mengapa|why)\b.{0,60}\b(?:naik|turun|jatuh|anjlok|melonjak|drop|pump|dump|crash)\b/i;
const CONCEPT = /\b(?:apa itu|apa yang dimaksud|apa arti|artinya apa|definisi|cara menghitung|bagaimana cara|rumus|maksudnya|konsep|cara membaca|belajar)\b/i;
const SCENARIO = /\b(?:skenario|setup|entry|sl|tp|stop ?loss|take ?profit|target|rr|risk ?reward|level)\b|\bsl\s*\/?\s*tp/i;
const NOW = /\b(?:sekarang|saat ini|terkini|bagaimana|gimana|harga|kondisi|analisa|analisis|teknikal|tren|trend|posisi)\b/i;
const ACTIVE = /\b(?:aset|asset|pair|instrumen|market|pasar)\b.{0,40}\b(?:aktif|ramai|bergerak|volatil|high demand|diminati)\b|\bpaling (?:aktif|bergerak|volatil|ramai|diminati)\b|\b(?:most active|high demand)\b/i;
const COMPARE = /\b(?:banding\w*|perbandingan|versus|vs|dibanding)\b/i;
const EXPLAIN = /\b(?:kenapa|mengapa|jelaskan|alasan\w*|why|maksud)\b/i;
const FOLLOW = /\b(?:itu|tadi|nya|tersebut|kalau|gimana dengan|bagaimana dengan|yang sama)\b|-nya\b/i;

export const instrumentsIn = (m: string) => ALIASES.filter(([, re]) => re.test(m)).map(([s]) => s);
export const timeframeIn = (m: string): Tf | null =>
  /\b(?:m15|15m|15\s*(?:menit|min(?:ute)?s?))\b/i.test(m) ? "M15"
  : /\b(?:h4|4h|4\s*(?:jam|jaman|hours?)|empat jam)\b/i.test(m) ? "H4"
  : /\b(?:d1|1d|harian|daily|1\s*hari|sehari)\b/i.test(m) ? "D1"
  : /\b(?:h1|1h|1\s*(?:jam|jaman|hour)|sejam|hourly)\b/i.test(m) ? "H1" : null;
/** An interval outside 15 menit / 1 jam / 4 jam / harian, as the user wrote it; null when none is asked. */
export function otherTimeframeIn(m: string): string | null {
  if (/\b(?:mingguan|weekly|bulanan|monthly|w1|mn1?)\b/i.test(m)) return m.match(/\b(?:mingguan|weekly|bulanan|monthly|w1|mn1?)\b/i)![0];
  for (const x of m.matchAll(/\b(\d+)\s*(menit|min|m|jam|h|hari|d)\b|\b([mhd])(\d+)\b/gi)) {
    const n = Number(x[1] ?? x[4]), u = (x[2] ?? x[3]).toLowerCase()[0];
    const ok = u === "m" ? n === 15 : u === "j" || u === "h" ? n === 1 || n === 4 : n === 1;
    if (!ok) return x[0];
  }
  return null;
}

/**
 * null = not a market question (concept questions, news/cause questions and everything else keep their own path).
 * prior = the immediately preceding market turn; inherited only when this message still points at it (scenario words,
 * a timeframe alone, or a reference word) and names no instrument itself. Anything the user writes explicitly wins.
 */
export function routeMarket(message: string, prior: MarketRequest | null = null): MarketRequest | null {
  const m = message.trim(), named = instrumentsIn(m), tf = timeframeIn(m), explain = EXPLAIN.test(m);
  if (!m || NEWS.test(m)) return null;
  if (CONCEPT.test(m) && !SCENARIO.test(m.replace(CONCEPT, "")) || CONCEPT.test(m) && !named.length) return null;
  if (ACTIVE.test(m)) return { kind: "ACTIVE", instruments: [], timeframe: "H1", explain }; // activity is always compared on H1
  // Indonesian index/stocks: no licensed timestamped feed here. Prices/levels → honest refusal; anything else → the news path.
  if (!named.length && ID_MARKET.test(m)) return SCENARIO.test(m) || /\bharga\b/i.test(m) ? { kind: "UNSUPPORTED", instruments: [], timeframe: tf ?? "H1", explain: false, asked: m.match(ID_MARKET)![0].toUpperCase() } : null;
  if (!named.length && OUTSIDE.test(m) && (SCENARIO.test(m) || /\bharga\b/i.test(m))) return { kind: "UNSUPPORTED", instruments: [], timeframe: tf ?? "H1", explain: false, asked: m.match(OUTSIDE)![0] };
  const context = prior && (prior.kind !== "UNSUPPORTED" || prior.badTf) ? prior : null; // an earlier market answer this can refer to
  const other = otherTimeframeIn(m), keepTf = tf ?? context?.timeframe ?? "H1";
  // An unoffered interval is explained with the choices; never swapped for another one.
  if (other && !tf && (named.length || context))
    return { kind: "UNSUPPORTED", instruments: named.length ? named.slice(0, 2) : context!.instruments, timeframe: context?.timeframe ?? "H1", explain: false, badTf: other };
  if (named.length >= 2 && COMPARE.test(m)) return { kind: "COMPARE", instruments: named.slice(0, 2), timeframe: keepTf, explain };
  if (context?.kind === "CLARIFY" && named.length === 1) return { kind: "VIEW", instruments: named, timeframe: keepTf, explain: explain || context.explain };
  const follows = Boolean(context && FOLLOW.test(m));
  if (named.length) return NOW.test(m) || SCENARIO.test(m) || tf || follows ? { kind: "VIEW", instruments: [named[0]], timeframe: tf ?? (follows ? context!.timeframe : "H1"), explain } : null;
  if (!context || !(SCENARIO.test(m) || FOLLOW.test(m) || (tf && m.length < 40))) return null;
  // Several assets were on screen: a level/scenario follow-up must name one; a comparison may change timeframe together.
  const many = context.kind === "ACTIVE" || context.kind === "CLARIFY" || context.instruments.length > 1;
  if (many && (SCENARIO.test(m) || context.kind !== "COMPARE"))
    return { kind: "CLARIFY", instruments: context.kind === "ACTIVE" || !context.instruments.length ? RELEASE_INSTRUMENTS : context.instruments, timeframe: keepTf, explain };
  if (!context.instruments.length) return null;
  return { kind: context.kind === "UNSUPPORTED" ? "VIEW" : context.kind, instruments: context.instruments, timeframe: keepTf, explain };
}

export async function marketPayload(req: MarketRequest, deps: MarketDeps): Promise<MarketPayload> {
  const now = (deps.now ?? Date.now)();
  const base = { request: req, generated_at: new Date(now).toISOString(), rules: RULES.version };
  // REPLAY: each instrument is judged at its own recorded fetch time, so the original timestamps keep their meaning.
  const clock = (sym: string) => (deps.cfg.replay ? replayClock(deps.cfg.replay, sym) ?? now : now);
  const at = (sym: string): MarketDeps => (deps.cfg.replay ? { ...deps, now: () => clock(sym) } : deps);
  // CLARIFY offers only assets this server actually serves (UAT 3 Dec 2026: BTC was offered while out of scope).
  if (req.kind === "CLARIFY") return { ...base, request: { ...req, instruments: req.instruments.filter((x) => deps.cfg.scope.some((p) => p.startsWith(`${x}:`))) }, analyses: [] };
  if (req.kind === "UNSUPPORTED") return { ...base, analyses: [] }; // nothing to fetch
  if (req.kind === "ACTIVE") {
    const snaps = await Promise.all(WATCHLIST.filter((i) => inScope(deps.cfg, i.symbol, "H1")).map((i) => getSnapshot(i.symbol, "H1", at(i.symbol)))); // in-scope only: no request, no row
    return { ...base, analyses: [], active: rankActivity(snaps.map((s) => activity(s, analyze(s, clock(s.instrument))))) };
  }
  const snaps = await Promise.all(req.instruments.map((s) => getSnapshot(s, req.timeframe, at(s))));
  return { ...base, analyses: snaps.map((s) => analyze(s, clock(s.instrument))) };
}

const f = (x: number | null | undefined, d: number) => (x === null || x === undefined ? "–" : x.toFixed(d));
export const sourceLine = (a: Analysis) => `${a.replay ? `REPLAY rekaman ${a.replay.slice(0, 16).replace("T", " ")} UTC · ` : ""}${a.mock ? "DEMO data tiruan · " : ""}${a.venue}`;
const hm = (t: string | null | undefined) => (t ? `${t.slice(0, 16).replace("T", " ")} UTC` : "–");
const PRICE = /\b(?:harga|berapa|price|quote)\b/i;
const DATA_TEXT: Partial<Record<string, string>> = { DELAYED: "datanya sedang tertunda", STALE: "datanya sudah terlalu lama", CLOSED: "market sedang tutup menurut provider" };
const firstSentence = (t: string) => t.split(/(?<=\.)\s+/)[0];

/**
 * Plain-language summary of one analysis, 1–3 short sentences, deterministic (no model). It says what the result means;
 * the card carries the price/levels and "Detail perhitungan" the technical record. Preferences only change how much is
 * said (length) and whether the technical reason is quoted (style); never a number or the scenario decision.
 */
export function plainSummary(a: Analysis, opts: { askedPrice?: boolean; prefs?: Pick<Preferences, "explanation_style" | "response_length"> } = {}) {
  const s = a.scenario, d = a.digits, q = a.quote, up = a.trend === "UP";
  // The data label is said once: in the price sentence when the price was asked, otherwise here.
  const who = `${opts.askedPrice ? "" : a.replay ? `Menurut rekaman REPLAY ${hm(a.replay)} (bukan kondisi saat ini), ` : a.mock ? "Dengan data DEMO, " : ""}${a.instrument} ${TF_LABEL[a.timeframe]}`;
  const price = q ? `Harga terakhir ${a.instrument} ${f(q.price, d)} ${a.currency} (${q.price_type === "LAST_TRADE" ? "transaksi terakhir" : "harga agregat"} ${a.venue.replace(/ \(agregat\)$/, "")}, ${hm(q.market_time)}${a.replay ? ", rekaman REPLAY" : a.mock ? ", DEMO" : ""}).`
    : `Harga ${a.instrument} belum tersedia.`;
  const trend = a.trend === "UP" ? "cenderung naik" : a.trend === "DOWN" ? "cenderung turun" : null;
  const area = up ? "support" : "resistance", target = up ? "resistance" : "support";
  const why: Record<string, string> = {
    NO_ANCHOR: `belum ada area ${area} yang terkonfirmasi di dekat harga`, FAR: `harga masih terlalu jauh dari area ${area}`,
    NO_TARGET: `belum ada area ${target} yang jelas sebagai target`, GEOMETRY: "level setup-nya tidak valid setelah dibulatkan",
    LOW_RR: "potensi hasilnya belum sebanding dengan risikonya", MOVED: "harga sudah bergerak terlalu jauh dari titik masuk setup",
    EXPIRED: "setup sebelumnya sudah kedaluwarsa", FEW_CANDLES: "candle yang tersedia belum cukup",
    LOW_RANGE: "beberapa candle terakhir bergerak sangat sempit, jadi volatilitasnya belum bisa diukur dengan andal",
    DATA: DATA_TEXT[a.status] ?? (a.status === "FRESH" ? "ada masalah kualitas data (lihat detail di kartu)" : `datanya belum tersedia: ${a.status_reason}`),
  };
  const missing = ["UNSUPPORTED", "ERROR", "LIMITED", "DISABLED"].includes(a.status)
    ? `${a.replay ? "Di rekaman REPLAY, data" : "Data"} ${a.instrument} ${TF_LABEL[a.timeframe]} belum tersedia: ${a.status_reason.replace(/^REPLAY:\s*/, "").split(";")[0].replace(/\.$/, "").replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}.` : null;
  const verdict = missing ?? (s.side !== "WAIT"
    ? `${who} ${trend} dan harga dekat area ${area}, jadi ada skenario ${s.side} edukatif yang memenuhi syarat; entry, SL, dan TP ada di kartu.`
    : s.code === "NO_TREND" ? `${who} arahnya belum jelas, jadi belum ada skenario yang memenuhi syarat.`
    : s.code && trend && !["DATA", "FEW_CANDLES", "LOW_RANGE"].includes(s.code) ? `${who} ${trend}, tetapi ${why[s.code]}, jadi belum ada skenario yang memenuhi syarat.`
    : `${who} belum punya skenario: ${(s.code ? why[s.code] : firstSentence(s.reasons[0] ?? a.status_reason)).replace(/\.$/, "")}.`);
  const out = opts.askedPrice && !missing ? [price, verdict] : [verdict];
  const len = opts.prefs?.response_length ?? "concise", technical = opts.prefs?.explanation_style === "technical";
  if (len !== "concise") out.push(s.side !== "WAIT" ? `Skenario batal bila harga menembus area ${area} atau bergerak terlalu jauh sebelum entry.`
    : `Hasil dihitung ulang setelah candle ${TF_LABEL[a.timeframe]} berikutnya tutup.`);
  if ((technical || len === "detailed") && s.reasons[0]) out.push(`Detail teknis: ${firstSentence(s.reasons[0])}`);
  return out.join(" ");
}
const DISCLAIMER = "Contoh belajar dari aturan tetap pada candle tertutup, bukan sinyal atau rekomendasi.";

/** The deterministic answer: a short plain summary per instrument; numbers and levels live on the card. */
export function marketOutcome(state: LearningState, p: MarketPayload, opts: { message?: string; prefs?: Pick<Preferences, "explanation_style" | "response_length"> } = {}): Outcome {
  const sec = (text: string, refs: string[] = []) => ({ kind: "SUMMARY" as const, text, context_ids: [], evidence_refs: refs });
  const askedPrice = PRICE.test(opts.message ?? "");
  const r = p.request, choices = (sym: string) => TFS.filter((t) => { const i = instrumentOf(sym); return i && supports(i, t); }).map((t) => TF_LABEL[t]).join(", ");
  const sections = r.kind === "CLARIFY" ? [sec(`Untuk aset yang mana: ${r.instruments.join(", ")}? Sebutkan satu, misalnya "${r.instruments[0]}".`)]
    : r.kind === "UNSUPPORTED" && r.badTf ? [sec(`Interval ${r.badTf} belum didukung. ${r.instruments.length ? r.instruments.map((x) => `Pilihan untuk ${x}: ${choices(x)}.`).join(" ") : "Pilihan: 15 menit, 1 jam, 4 jam, atau harian."}`)]
    : r.kind === "UNSUPPORTED" && r.asked === INTERNAL_ONLY ? [sec(INTERNAL_ONLY_TEXT)]
    : r.kind === "UNSUPPORTED"
    ? [sec(/^(?:IHSG|IDX|BEI|BBCA|BBRI|BMRI|TLKM|ASII|SAHAM INDONESIA)$/.test(p.request.asked ?? "")
      ? `Harga dan analisis teknikal ${p.request.asked} belum tersedia karena aplikasi ini belum punya feed harga saham Indonesia yang berizin. Berita atau pengumuman terbarunya tetap bisa ditanyakan.`
      : `${p.request.asked} tidak ada di watchlist MVP (${WATCHLIST.map((i) => i.symbol).join(", ")}), jadi harga dan skenarionya tidak tersedia.`)]
    : p.active ? [sec(activeText(p.active))]
    : p.analyses.map((a) => sec(plainSummary(a, { askedPrice, prefs: opts.prefs }), [`market:${a.snapshot_id}`]));
  const next: LearningState = state.pending ? { mode: "QUESTION", learning_state: "READY", pending: null,
    suspended_pending: state.pending.kind === "METADATA" || state.pending.kind === "CLARIFICATION" ? state.suspended_pending : state.pending } : state;
  const rows = [...p.analyses, ...(p.active?.crypto ?? []), ...(p.active?.fx_metal ?? [])];
  return { status: "COMPLETED", next, content: { mode: "QUESTION", assessment: null, sections, follow_up: null,
    evidence_refs: p.analyses.map((a) => `market:${a.snapshot_id}`),
    uncertainties: [...(["UNSUPPORTED", "CLARIFY"].includes(r.kind) ? [] : [DISCLAIMER]), ...(rows.some((a) => a.mock) ? ["Data DEMO tiruan, bukan harga market nyata."] : []),
      ...(rows.some((a) => a.replay) ? ["Data REPLAY: rekaman respons provider yang diputar ulang dengan timestamp asli, bukan kondisi saat ini."] : [])] } };
}

/**
 * Technical activity in plain words, H1 only, each group by its own measure (crypto: relative quote volume; forex/metals:
 * 24h move in ATR). Groups are never merged into one ranking; a lone eligible asset is described, not called the winner;
 * ineligible data (stale, faulty, too few candles) is never ranked. Activity is not buying demand or money flow.
 */
export function activeText(x: NonNullable<MarketPayload["active"]>) {
  const all = [...x.crypto, ...x.fx_metal], replay = all.find((a) => a.replay)?.replay;
  const names = all.map((a) => a.instrument).join(", ");
  const head = `${replay ? `Menurut rekaman REPLAY ${hm(replay)} (bukan kondisi saat ini), aktivitas` : all.some((a) => a.mock) ? "Dengan data DEMO, aktivitas" : "Aktivitas"} teknikal 1 jam untuk ${names}; ini ukuran gerak/volume, bukan permintaan beli atau arus dana.`;
  const group = (rows: Activity[], metric: (a: Activity) => number | null, said: (a: Activity) => string, name: string) => {
    const ok = rows.filter((a) => metric(a) !== null).sort((p, q) => metric(q)! - metric(p)!), out = rows.filter((a) => metric(a) === null);
    const rest = out.length ? ` ${out.map((a) => a.instrument).join(" dan ")} belum bisa dinilai karena datanya belum memadai.` : "";
    if (!ok.length) return rows.length ? `Di ${name}, belum bisa ditentukan.${rest}` : "";
    if (ok.length === 1) return `${ok[0].instrument} ${said(ok[0])}.${rest}`;
    return `Di ${name}, ${ok[0].instrument} lebih aktif (${said(ok[0])}) dibanding ${ok.slice(1).map((a) => `${a.instrument} (${said(a)})`).join(", ")}.${rest}`;
  };
  if (!all.some((a) => a.relative_volume !== null || a.move_atr !== null)) return `${head} Belum bisa menentukan aset yang paling aktif karena datanya belum cukup.`;
  return [head, group(x.crypto, (a) => a.relative_volume, (a) => `volume 24 jamnya ${a.relative_volume!.toFixed(2)}× rata-rata hari sebelumnya`, "crypto"),
    group(x.fx_metal, (a) => a.move_atr, (a) => `bergerak ${a.move_atr!.toFixed(2)}× ATR dalam 24 jam`, "forex/metals")].filter(Boolean).join(" ");
}

// ---------- optional AI explanation ----------

export const MARKET_PROMPT_VERSION = "market-s4"; // s4 (UAT 3 Dec 2026): no internal field names/codes in the text // s3: + Custom Rules style/length lines; s2 rules (qualitative only, levels in the card) kept
const SYSTEM = `Kamu mentor belajar trading. Jelaskan dalam bahasa Indonesia, maksimal 120 kata, MENGAPA aturan server menghasilkan hasil di DATA.
Jangan menulis angka apa pun: harga, entry, SL, TP, RR, nilai indikator, waktu, persentase atau probabilitas. Level persis sudah ditampilkan di kartu; cukup rujuk "lihat kartu". Nama indikator (EMA20, EMA50, ATR14) dan timeframe (M15, H1) boleh.
Arah hanya "side" instrumen itu pada DATA. Saat membandingkan, sebut nama instrumen di setiap kalimat yang menyebut arah, dan jangan menukar arah antarinstrumen. Bila side WAIT jangan menyarankan buy/sell.
Tulis JSON sesuai schema: turn_intent "NEW_QUESTION", assessment null, follow_up null, annotation_proposals [], context_ids [] di setiap section. Section hanya SUMMARY, SCENARIO atau INVALIDATION; setiap section mencantumkan evidence_refs berisi ref snapshot yang dibahas (mis. "market:mkt_…").
Ini contoh belajar, bukan sinyal atau saran. Jangan mengklaim membaca widget TradingView, harga live, atau berita. Bila status bukan FRESH, sebutkan keterbatasannya.
Tulis untuk orang awam. Nama field dan kode di DATA (side, snapshot, ref, status, FRESH, DELAYED, STALE, WAIT, BUY, SELL, LOW_RANGE, LOW_RR) tidak boleh ditulis di teks. Untuk side WAIT tulis "belum ada skenario yang memenuhi syarat"; untuk BUY/SELL tulis "skenario beli/jual edukatif"; status FRESH berarti "data masih baru".`;

const NO_DIGITS = (t: string) => t.replace(/\d+(?:[.,:]\d+)*/g, "[lihat kartu]");
export function buildMarketPrompt(message: string, p: MarketPayload, prefs?: Pick<Preferences, "explanation_style" | "response_length">) {
  return { system: prefs ? `${SYSTEM}\nPREFERENSI GAYA (tidak mengubah aturan di atas):\n${styleLengthLines(prefs)}` : SYSTEM, input: JSON.stringify({ DATA: { user_message: message, rules: p.rules, snapshots: p.analyses.map((a) => ({ ref: `market:${a.snapshot_id}`,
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
    // Plain language (UAT 3 Dec 2026): internal field names and codes never reach the reader; the server text is used instead.
    if (/\b(?:side|snapshot|FRESH|DELAYED|STALE|WAIT|LOW_RANGE|LOW_RR|BUY|SELL)\b/.test(s.text)) errors.push("Istilah internal (side/snapshot/kode status) tidak boleh ditulis");
  }
  const words = [...d.sections.map((s) => s.text), ...d.uncertainties].join(" ").split(/\s+/).filter(Boolean).length;
  if (words > 200) errors.push(`Penjelasan ${words} kata terlalu panjang`);
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, outcome: { ...base, content: { ...base.content, sections: d.sections.map((s) => ({ ...s, context_ids: [] })),
    uncertainties: [...d.uncertainties, ...base.content.uncertainties] } } };
}
