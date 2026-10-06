import { z } from "zod";

const UTC = z.iso.datetime({ offset: false });
export const SnapshotBinding = z.object({ context_id: z.string().min(1).max(200), snapshot_id: z.uuid() }).strict();
export type SnapshotBinding = z.infer<typeof SnapshotBinding>;
export const ContextSelector = z.discriminatedUnion("source_type", [
  z.object({ source_type: z.literal("TEXT_ONLY") }).strict(),
  SnapshotBinding.extend({ source_type: z.literal("PLATFORM_DATA") }).strict(),
  z.object({ source_type: z.literal("UPLOADED_IMAGE") }).loose(),
]);
export type ContextSelector = z.infer<typeof ContextSelector>;
export const HistoricalContext = SnapshotBinding.extend({
  source_type: z.literal("PLATFORM_DATA"), symbol: z.literal("WETH/USDC"), timeframe: z.literal("1h"),
  captured_at: UTC, market_time: UTC, timezone: z.literal("UTC"), data_status: z.literal("HISTORICAL"),
}).strict();
export type HistoricalContext = z.infer<typeof HistoricalContext>;
export type TextContext = { context_id: "ctx_text"; snapshot_id: null; source_type: "TEXT_ONLY";
  symbol: null; timeframe: null; captured_at: null; market_time: null; timezone: null; data_status: null };
export type ContextRef = HistoricalContext | TextContext;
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
