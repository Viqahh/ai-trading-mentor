import { z } from "zod";

const UTC = z.iso.datetime({ offset: false });
export const SnapshotBinding = z.object({ context_id: z.string().min(1).max(200), snapshot_id: z.uuid() }).strict();
export type SnapshotBinding = z.infer<typeof SnapshotBinding>;
export const ContextSelector = z.discriminatedUnion("source_type", [
  z.object({ source_type: z.literal("TEXT_ONLY") }).strict(),
  SnapshotBinding.extend({ source_type: z.literal("PLATFORM_DATA") }).strict(),
  // TA3 §4.1. user_* claims are frozen on the first Send only; confirmed labels are bound to one observation.
  z.object({
    source_type: z.literal("UPLOADED_IMAGE"),
    attachment_id: z.uuid(),
    user_symbol: z.string().regex(/^[A-Za-z0-9./:_-]{1,20}$/).nullable().default(null),
    user_timeframe: z.string().regex(/^[A-Za-z0-9]{1,6}$/).nullable().default(null),
    confirmed: z.object({
      observation_id: z.uuid(),
      label_ids: z.array(z.string().regex(/^lbl-\d{1,3}$/)).min(1).max(20),
    }).strict().nullable().default(null),
  }).strict(),
]);
export type ContextSelector = z.infer<typeof ContextSelector>;
export const HistoricalContext = SnapshotBinding.extend({
  source_type: z.literal("PLATFORM_DATA"), symbol: z.literal("WETH/USDC"), timeframe: z.literal("1h"),
  captured_at: UTC, market_time: UTC, timezone: z.literal("UTC"), data_status: z.literal("HISTORICAL"),
}).strict();
export type HistoricalContext = z.infer<typeof HistoricalContext>;
export const ImageContext = SnapshotBinding.extend({
  context_id: z.string().regex(/^ctx_img_[0-9a-f]{8}$/), source_type: z.literal("UPLOADED_IMAGE"),
  symbol: z.null(), timeframe: z.null(), captured_at: UTC, market_time: z.null(), timezone: z.null(), data_status: z.literal("UNKNOWN"),
}).strict();
export type ImageContext = z.infer<typeof ImageContext>;
/** Image snapshot payload, built in SQL by mentor_claim_turn on the first Send (TA3 §3.3). */
export const ImageSnapshot = z.object({
  context: ImageContext, fixture_id: z.string().startsWith("upload:"), fixture_hash: z.string().regex(/^[a-f0-9]{64}$/),
  attachment_id: z.uuid(), mime: z.string(), width: z.number().int(), height: z.number().int(),
  user_claimed: z.object({ symbol: z.string().nullable(), timeframe: z.string().nullable() }).strict(),
}).strict();
export type ImageSnapshot = z.infer<typeof ImageSnapshot>;

// Observer output (TA3 §4.2). Labels/observations are untrusted image readings, never context metadata.
const Region = z.object({ x: z.number().min(0), y: z.number().min(0), w: z.number().gt(0), h: z.number().gt(0) }).strict()
  .refine(r => r.x + r.w <= 1 && r.y + r.h <= 1, "region harus di dalam gambar (x+w≤1, y+h≤1)").nullable();
export const ImageObservation = z.object({
  quality: z.enum(["CLEAR", "PARTIAL", "UNREADABLE", "NOT_A_CHART"]),
  symbol_label: z.string().regex(/^lbl-\d{1,3}$/).nullable(),
  timeframe_label: z.string().regex(/^lbl-\d{1,3}$/).nullable(),
  observations: z.array(z.object({ id: z.string().regex(/^obs-\d{1,3}$/), description: z.string().min(1).max(300), region: Region }).strict()).max(12),
  readable_labels: z.array(z.object({
    id: z.string().regex(/^lbl-\d{1,3}$/), text: z.string().min(1).max(80),
    kind: z.enum(["PRICE_AXIS", "PRICE_TAG", "TIME_AXIS", "SYMBOL", "TIMEFRAME", "INDICATOR", "OTHER"]), region: Region,
  }).strict()).max(30),
  uncertainties: z.array(z.string().min(1).max(300)).max(5),
  needs_clarification: z.boolean(),
}).strict().superRefine((o, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  const seq = (ids: string[], prefix: string) => ids.every((id, i) => id === `${prefix}-${i + 1}`);
  if (!seq(o.observations.map(x => x.id), "obs") || !seq(o.readable_labels.map(x => x.id), "lbl")) fail("id harus unik dan berurutan");
  const kind = new Map(o.readable_labels.map(l => [l.id, l.kind]));
  if (o.symbol_label && kind.get(o.symbol_label) !== "SYMBOL") fail("symbol_label harus menunjuk label SYMBOL");
  if (o.timeframe_label && kind.get(o.timeframe_label) !== "TIMEFRAME") fail("timeframe_label harus menunjuk label TIMEFRAME");
  if (o.quality === "NOT_A_CHART" && (o.observations.length || o.readable_labels.length)) fail("NOT_A_CHART tanpa observasi/label");
  if (o.quality === "UNREADABLE" && o.readable_labels.some(l => l.kind === "PRICE_AXIS" || l.kind === "PRICE_TAG")) fail("UNREADABLE tanpa label numerik");
  if (o.needs_clarification && !o.uncertainties.length) fail("needs_clarification memerlukan uncertainty");
});
export type ImageObservation = z.infer<typeof ImageObservation>;

export type TextContext = { context_id: "ctx_text"; snapshot_id: null; source_type: "TEXT_ONLY";
  symbol: null; timeframe: null; captured_at: null; market_time: null; timezone: null; data_status: null };
export type ContextRef = HistoricalContext | TextContext | ImageContext;

/** Image facts shown with a tutor answer. Unconfirmed labels are readings, never ground truth (TA3 §4.4/§4.5). */
export type ImageEvidence = {
  evidence_ref: string; context_id: string; snapshot_id: string; observation_id: string;
  kind: "OBSERVATION" | "LABEL"; text: string; numeric: number | null; confirmed: boolean;
};
export type MetadataResolution = { field: "symbol" | "timeframe"; choice: "LABEL" | "CLAIM" | "UNKNOWN"; value: string | null; observation_id: string; turn_id: string };
export const META_FIELDS = ["symbol", "timeframe"] as const;
/**
 * D-97 review: the metadata in force for one field. A resolution supersedes the first claim — UNKNOWN included, which
 * settles the field as unknown — and the claim counts only while no resolution exists for it (same order as
 * `metadataText` shows the user). Shared by the validator exemption, the prompt's confirmation invitation and the UI
 * candidate line, so none of them offers or forbids what another already settled.
 */
export const effectiveMeta = (field: (typeof META_FIELDS)[number], resolutions: MetadataResolution[],
  claimed?: { symbol: string | null; timeframe: string | null } | null): { settled: boolean; value: string | null } => {
  const r = resolutions.filter((x) => x.field === field).at(-1);
  if (r) return { settled: true, value: r.value };
  const value = claimed?.[field] ?? null;
  return { settled: value !== null, value };
};
export type ImageTurnInfo = {
  observation_id: string | null; quality: ImageObservation["quality"] | null;
  evidence: ImageEvidence[]; resolutions: MetadataResolution[];
};

/**
 * Observation descriptions are model readings without provenance (D-61 audit): every number in them is masked before it
 * can be shown or stored as evidence, so an estimated price never becomes a displayed numeric fact. Qualitative wording
 * stays; exact numbers reach the user only as readable labels, with their own confirmation status.
 */
export const UNLABELED_NUMBER = "[angka tanpa label]";
/** Version of the image evidence policy above; bump when what evidence may show changes (binds eval resume, D-61). */
export const IMAGE_EVIDENCE_POLICY = "mask-unlabelled-numbers-v1";
export const maskReading = (text: string) => text.replace(/\d+(?:[.,:]\d+)*/g, UNLABELED_NUMBER);
/** Read boundary for envelopes stored before the mask existed (GET, replay): observation evidence is masked again. */
export const safeImageInfo = (i: ImageTurnInfo): ImageTurnInfo =>
  ({ ...i, evidence: i.evidence.map((e) => (e.kind === "OBSERVATION" ? { ...e, text: maskReading(e.text), numeric: null } : e)) });
export const safeEnvelope = <T extends { image?: ImageTurnInfo } | null>(e: T): T => (e?.image ? { ...e, image: safeImageInfo(e.image) } : e);
export const safeObservation = (o: ImageObservation): ImageObservation =>
  ({ ...o, observations: o.observations.map((x) => ({ ...x, description: maskReading(x.description) })) });

/**
 * NUMBER_FORMAT_POLICY (real-chart review, Indonesian TradingView): a number token is read with two strict grammars —
 * US (1,234.56: comma groups of 3, dot decimal) and ID (1.234,56: dot groups of 3, comma decimal). One reading → VALID;
 * both readings equal → VALID; both valid but different ("19.098", "1,234") → AMBIGUOUS; none → INVALID ("1.23.4").
 * Never guessed from instrument, UI language or axis series. Before this policy every token was read as US (v0).
 */
export const NUMBER_FORMAT_POLICY = "price-number-auto-v3"; // v2: sign kept (ASCII +/-, U+2212); v3: attached sign kept after letters/commas too
export type NumberReading = { status: "VALID"; value: number } | { status: "AMBIGUOUS"; values: number[] } | { status: "INVALID" };
const US_NUMBER = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const ID_NUMBER = /^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
export function readNumber(text: string): NumberReading {
  const t = text.trim().replace(/\u2212/g, "-"); // U+2212 minus reads as "-"; raw label text is never rewritten
  const values = [...new Set([
    ...(US_NUMBER.test(t) ? [Number(t.replace(/,/g, ""))] : []),
    ...(ID_NUMBER.test(t) ? [Number(t.replace(/\./g, "").replace(",", "."))] : []),
  ].filter(Number.isFinite))];
  return values.length === 1 ? { status: "VALID", value: values[0] } : values.length ? { status: "AMBIGUOUS", values } : { status: "INVALID" };
}
/** Every reading a token may stand for (VALID: one, AMBIGUOUS: both, INVALID: none); used to keep unconfirmed values out. */
export const numberReadings = (text: string) => { const r = readNumber(text); return r.status === "VALID" ? [r.value] : r.status === "AMBIGUOUS" ? r.values : []; };
/**
 * Whole number tokens in free text: digits joined by single . or , between digits (a sentence-final "." or ", " ends it),
 * with its attached sign: U+2212 always (a mathematical minus), ASCII +/- unless right after a digit ("10-12" is a range).
 * "Harga-1.1233" and ",-1.1233" stay negative; "ta3-p8" has no digit after "-"; a list bullet "- 1.1233" has a space.
 */
export const numberTokens = (text: string) => text.match(/(?:(?<!\p{N})[+-]|\u2212)?\d+(?:[.,]\d+)*/gu) ?? [];

/** Verified price value of a label: only PRICE_AXIS/PRICE_TAG with a VALID reading; anything else → null. No guessing. */
export function labelNumber(l: { kind: string; text: string }): number | null {
  const r = readNumber(l.text);
  return (l.kind === "PRICE_AXIS" || l.kind === "PRICE_TAG") && r.status === "VALID" ? r.value : null;
}
/** What the tutor is told about a confirmed label's number: raw text is kept apart from a verified value. */
export const labelValueStatus = (l: { kind: string; text: string }) =>
  l.kind === "PRICE_AXIS" || l.kind === "PRICE_TAG" ? readNumber(l.text).status : "NOT_PRICE";
export const Candle = z.object({
  candle_id: z.string().min(1), time: UTC,
  open: z.number().finite().positive(), high: z.number().finite().positive(),
  low: z.number().finite().positive(), close: z.number().finite().positive(),
  volume: z.number().finite().nonnegative().nullable(), closed: z.boolean(),
}).strict().refine(c => c.high >= Math.max(c.open, c.close, c.low) && c.low <= Math.min(c.open, c.close), "OHLC tidak valid");
export type Candle = z.infer<typeof Candle>;
export const HistoricalSnapshot = z.object({
  context: HistoricalContext, fixture_id: z.string().min(1), fixture_hash: z.string().regex(/^[a-f0-9]{64}$/),
  provider: z.literal("Chainticks"), exchange: z.literal("Uniswap V2 (Ethereum)"),
  price_basis: z.literal("effective swap execution ratio"), volume_unit: z.literal("WETH"), cutoff: UTC,
  candles: z.array(Candle).min(1).max(300), visible_range: z.object({ from: UTC, to: UTC }).strict(),
  visible_indicators: z.array(z.never()).max(0),
  user_annotations: z.array(z.object({ id: z.literal("reference-08-open"), label: z.string(), price: z.number().finite().positive(),
    candle_id: z.string(), field: z.literal("open"), provenance: z.literal("REVIEWED_EDUCATIONAL_REFERENCE") }).strict()).max(1),
  attribution: z.string().min(1), review_scope: z.literal("LOCAL_DEVELOPMENT_ONLY"),
}).strict().superRefine((s, ctx) => {
  const ids = new Set<string>(); let previous = -Infinity;
  const cutoff = Date.parse(s.cutoff);
  for (const [i, c] of s.candles.entries()) {
    const time = Date.parse(c.time);
    if (ids.has(c.candle_id) || time <= previous || time % 3_600_000 !== 0 || time >= cutoff || c.closed !== (time + 3_600_000 <= cutoff))
      ctx.addIssue({ code: "custom", path: ["candles", i], message: "Candle duplicate/order/hour/cutoff/closed tidak valid" });
    ids.add(c.candle_id); previous = time;
  }
  if (Date.parse(s.visible_range.from) !== Date.parse(s.candles[0].time) || Date.parse(s.visible_range.to) !== Date.parse(s.candles.at(-1)!.time) || Date.parse(s.context.market_time) !== Date.parse(s.candles.at(-1)!.time))
    ctx.addIssue({ code: "custom", message: "Visible range dan market time harus sama dengan candle" });
  for (const a of s.user_annotations) {
    const c = s.candles.find(c => c.candle_id === a.candle_id);
    if (!c || c.open !== a.price) ctx.addIssue({ code: "custom", message: "Reference tidak cocok dengan anchor candle" });
  }
});
export type HistoricalSnapshot = z.infer<typeof HistoricalSnapshot>;
export type EvidenceFact = SnapshotBinding & { evidence_ref: string; candle_id: string; time: string;
  field: "time" | "open" | "high" | "low" | "close" | "volume" | "closed" | "level";
  value: string | number | boolean; price: number | null };
export type Annotation = SnapshotBinding & { number: number; evidence_ref: string; label: string; candle_id: string; time: string; price: number };
