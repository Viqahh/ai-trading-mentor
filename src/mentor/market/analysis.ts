import { TF_MS, type Candle, type MarketSnapshot, type Tf } from "./data";

// D-99 one fixed rule set (written in docs/phases/MARKET-SCENARIOS.md §2), computed on closed candles only. No optimisation,
// no win rate, no confidence or probability: a scenario is a worked example of the rule, not a signal or advice.
export const RULES = {
  version: "mkt-rules-2",
  emaFast: 20, emaSlow: 50, atr: 14, slopeLookback: 5,
  swingSide: 2, swingLookback: 60, supportLookback: 30,
  nearAtr: 1.5, slBufferAtr: 0.5, minRr: 1.5, maxQuoteDriftAtr: 0.5, validCandles: 4, minCandles: 60,
  /** conservative heuristic: a closed candle whose range is below this share of the window's median range is "low-range" (cause not verified) */
  lowRange: 0.05,
} as const;

export function ema(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const k = 2 / (period + 1), out = [values.slice(0, period).reduce((a, b) => a + b, 0) / period]; // SMA seed
  for (let i = period; i < values.length; i++) out.push(values[i] * k + out[out.length - 1] * (1 - k));
  return out; // out[j] belongs to values[j + period - 1]
}
/** Wilder ATR: true range, first value = mean of the first `period` TRs. */
export function atr(c: Candle[], period: number): number | null {
  if (c.length < period + 1) return null;
  const tr = c.slice(1).map((x, i) => Math.max(x.h - x.l, Math.abs(x.h - c[i].c), Math.abs(x.l - c[i].c)));
  let a = tr.slice(0, period).reduce((s, x) => s + x, 0) / period;
  for (let i = period; i < tr.length; i++) a = (a * (period - 1) + tr[i]) / period;
  return a;
}
export type Swing = { price: number; time: string; index: number };
/** Fractal pivots: a high (low) strictly above (below) `side` candles on each side. The last `side` candles cannot confirm one. */
export function swings(c: Candle[], side: number = RULES.swingSide) {
  const highs: Swing[] = [], lows: Swing[] = [];
  for (let i = side; i < c.length - side; i++) {
    const around = [...c.slice(i - side, i), ...c.slice(i + 1, i + 1 + side)];
    if (around.every((x) => c[i].h > x.h)) highs.push({ price: c[i].h, time: new Date(c[i].t).toISOString(), index: i });
    if (around.every((x) => c[i].l < x.l)) lows.push({ price: c[i].l, time: new Date(c[i].t).toISOString(), index: i });
  }
  return { highs, lows };
}

const scale = (d: number) => 10 ** d;
export const roundTo = (x: number, d: number, mode: "near" | "down" | "up" = "near") =>
  (mode === "down" ? Math.floor(x * scale(d) + 1e-9) : mode === "up" ? Math.ceil(x * scale(d) - 1e-9) : Math.round(x * scale(d))) / scale(d);
/** RR from the rounded levels, in integer price steps (no float drift), two decimals. */
export function rrOf(entry: number, sl: number, tp: number, d: number): number {
  const e = Math.round(entry * scale(d)), s = Math.round(sl * scale(d)), t = Math.round(tp * scale(d));
  return Math.round((Math.abs(t - e) / Math.abs(e - s)) * 100) / 100;
}
export const geometryOk = (side: "BUY" | "SELL", entry: number, sl: number, tp: number) =>
  side === "BUY" ? sl < entry && entry < tp : tp < entry && entry < sl;

/** Why there is no scenario, for the plain-language summary (the wording of `reasons` stays the technical record). */
export type WaitCode = "DATA" | "FEW_CANDLES" | "LOW_RANGE" | "NO_TREND" | "NO_ANCHOR" | "FAR" | "NO_TARGET" | "GEOMETRY" | "LOW_RR" | "EXPIRED" | "MOVED";
export type Scenario = { side: "BUY" | "SELL" | "WAIT"; entry: number | null; sl: number | null; tp: number | null; rr: number | null;
  reasons: string[]; invalidation: string[]; valid_until: string | null; /** absent on envelopes stored before it existed */ code?: WaitCode };
export type Analysis = {
  snapshot_id: string; instrument: string; group: MarketSnapshot["group"]; timeframe: Tf; provider: string; venue: string; currency: string; digits: number;
  status: MarketSnapshot["status"]; status_reason: string; issues: string[]; mock: boolean; replay: string | null; fetched_at: string; last_closed_at: string | null;
  forming_dropped: boolean; quote: MarketSnapshot["quote"]; close: number | null;
  indicators: { ema20: number; ema50: number; ema50_prev: number; atr14: number } | null;
  trend: "UP" | "DOWN" | "NEUTRAL" | null; support: Swing | null; resistance: Swing | null; scenario: Scenario; rules: string;
};

const fmt = (x: number, d: number) => x.toFixed(d);
const wait = (reasons: string[], code: WaitCode, invalidation: string[] = []): Scenario => ({ side: "WAIT", entry: null, sl: null, tp: null, rr: null, reasons, invalidation, valid_until: null, code });

/** Every number here comes from the snapshot's closed candles and its quote; the levels are rounded before RR and geometry. */
export function analyze(s: MarketSnapshot, now = Date.now()): Analysis {
  const d = s.digits, c = s.candles, base = { snapshot_id: s.snapshot_id, instrument: s.instrument, group: s.group, timeframe: s.timeframe, provider: s.provider,
    venue: s.venue, currency: s.currency, digits: d, status: s.status, status_reason: s.status_reason, issues: s.issues, mock: s.mock, replay: s.replay ?? null, fetched_at: s.fetched_at,
    last_closed_at: s.last_closed_at, forming_dropped: s.forming_dropped, quote: s.quote, rules: RULES.version };
  const none = (why: string, code: WaitCode) => ({ ...base, close: c.at(-1)?.c ?? null, indicators: null, trend: null, support: null, resistance: null, scenario: wait([why], code) });
  // Actionable only on FRESH data (closed candle within one interval and a valid quote ≤60 s) without any data issue.
  if (s.status !== "FRESH") return none(`Tidak ada skenario: ${s.status_reason}`, "DATA");
  if (s.issues.length) return none(`Tidak ada skenario: kualitas data bermasalah (${s.issues[0]}).`, "DATA");
  if (c.length < RULES.minCandles) return none(`Tidak ada skenario: hanya ${c.length} candle tertutup, perlu minimal ${RULES.minCandles}.`, "FEW_CANDLES");
  // Low-range candles, from the payload itself (no calendar; the cause, e.g. a closed or thin market, is NOT verified). Twelve
  // Data sent near-flat gold bars over the weekend instead of gaps. They stay in the series and in EMA20/50 and the Wilder ATR14
  // (nothing dropped or excluded). Conservative hold: any of them among the last 15 candles → WAIT with the reason, and a
  // swing on one is never used as anchor/target. ponytail: the 5% threshold is relative to the window's median range, so a
  // window that is mostly low-range (long holiday) is not detected; a verified session schedule is the upgrade path.
  const ranges = c.map((x) => x.h - x.l), median = [...ranges].sort((x, y) => x - y)[Math.floor(ranges.length / 2)];
  const isLow = (i: number) => ranges[i] < RULES.lowRange * median, lowCount = ranges.filter((_, i) => isLow(i)).length;
  const lowNote = lowCount ? `Jendela memuat ${lowCount} candle berentang rendah (di bawah ${RULES.lowRange * 100}% rentang median; heuristik konservatif, penyebabnya belum diverifikasi). Candle itu tetap di seri dan ikut dihitung di EMA dan ATR14 (Wilder); swing pada candle itu tidak dipakai untuk level.` : null;
  const atrLow = c.slice(-(RULES.atr + 1)).map((_, k) => c.length - RULES.atr - 1 + k).filter(isLow).length;
  if (atrLow) return none(`Tidak ada skenario: ${atrLow} dari ${RULES.atr + 1} candle terakhir berentang rendah, sehingga ATR14 mungkin belum mewakili volatilitas; skenario ditahan. ${lowNote}`, "LOW_RANGE");
  const closes = c.map((x) => x.c), e20 = ema(closes, RULES.emaFast), e50 = ema(closes, RULES.emaSlow), a = atr(c, RULES.atr)!;
  const ind = { ema20: e20.at(-1)!, ema50: e50.at(-1)!, ema50_prev: e50.at(-1 - RULES.slopeLookback)!, atr14: a };
  const C = closes.at(-1)!, last = c.length - 1;
  const trend = ind.ema20 > ind.ema50 && C > ind.ema50 && ind.ema50 > ind.ema50_prev ? "UP"
    : ind.ema20 < ind.ema50 && C < ind.ema50 && ind.ema50 < ind.ema50_prev ? "DOWN" : "NEUTRAL";
  const all = swings(c), sw = { highs: all.highs.filter((x) => !isLow(x.index)), lows: all.lows.filter((x) => !isLow(x.index)) }, recent = (x: Swing, n: number) => last - x.index <= n;
  const support = [...sw.lows].reverse().find((x) => recent(x, RULES.supportLookback) && x.price < C) ?? null;
  const resistance = [...sw.highs].reverse().find((x) => recent(x, RULES.supportLookback) && x.price > C) ?? null;
  const out = { ...base, close: C, indicators: ind, trend, support, resistance } as const;
  const note = (sc: Scenario): Scenario => (lowNote ? { ...sc, reasons: [...sc.reasons, lowNote] } : sc);
  const trendText = `EMA20 ${fmt(ind.ema20, d)} ${ind.ema20 > ind.ema50 ? "di atas" : "di bawah"} EMA50 ${fmt(ind.ema50, d)}`;
  if (trend === "NEUTRAL") return { ...out, scenario: note(wait([`Tren tidak jelas: ${trendText}, close ${fmt(C, d)}, tetapi syarat arah dan kemiringan EMA50 tidak terpenuhi bersamaan.`], "NO_TREND")) };
  const side = trend === "UP" ? "BUY" : "SELL";
  // BUY: close near the latest swing low below it (≤1.5 ATR), stop under it by 0.5 ATR, target = the latest swing high above
  // within the 60-candle window. SELL mirrors it. Missing swing, too far, RR < 1.5 or broken geometry → WAIT with the reason.
  const anchor = side === "BUY" ? support : resistance;
  const target = side === "BUY" ? [...sw.highs].reverse().find((x) => recent(x, RULES.swingLookback) && x.price > C)
    : [...sw.lows].reverse().find((x) => recent(x, RULES.swingLookback) && x.price < C);
  const anchorName = side === "BUY" ? "support swing" : "resistance swing", targetName = side === "BUY" ? "resistance" : "support";
  if (!anchor) return { ...out, scenario: note(wait([`Tren ${trend === "UP" ? "naik" : "turun"} (${trendText}), tetapi belum ada ${anchorName} terkonfirmasi dalam ${RULES.supportLookback} candle.`], "NO_ANCHOR")) };
  const dist = Math.abs(C - anchor.price);
  if (dist > RULES.nearAtr * a) return { ...out, scenario: note(wait([`Tren ${trend === "UP" ? "naik" : "turun"}, tetapi close ${fmt(C, d)} berjarak ${fmt(dist, d)} dari ${anchorName} ${fmt(anchor.price, d)}, lebih dari ${RULES.nearAtr} × ATR14 (${fmt(RULES.nearAtr * a, d)}). Tunggu harga kembali dekat area.`], "FAR")) };
  if (!target) return { ...out, scenario: note(wait([`Tren ${trend === "UP" ? "naik" : "turun"} dan harga dekat ${anchorName}, tetapi tidak ada ${targetName} swing dalam ${RULES.swingLookback} candle sebagai target.`], "NO_TARGET")) };
  const entry = roundTo(C, d), buf = RULES.slBufferAtr * a;
  const sl = side === "BUY" ? roundTo(anchor.price - buf, d, "down") : roundTo(anchor.price + buf, d, "up");
  const tp = side === "BUY" ? roundTo(target.price, d, "down") : roundTo(target.price, d, "up");
  if (!geometryOk(side, entry, sl, tp)) return { ...out, scenario: note(wait([`Level setelah pembulatan tidak valid (entry ${fmt(entry, d)}, SL ${fmt(sl, d)}, TP ${fmt(tp, d)}).`], "GEOMETRY")) };
  const rr = rrOf(entry, sl, tp, d);
  if (rr < RULES.minRr) return { ...out, scenario: note(wait([`Setup searah tren ada, tetapi RR ${rr.toFixed(2)} di bawah minimum ${RULES.minRr} (entry ${fmt(entry, d)}, SL ${fmt(sl, d)}, TP ${fmt(tp, d)}).`], "LOW_RR")) };
  const lastClose = Date.parse(s.last_closed_at!), until = lastClose + RULES.validCandles * TF_MS[s.timeframe];
  const invalidation = [
    `Candle ${s.timeframe} close ${side === "BUY" ? "di bawah" : "di atas"} ${anchorName} ${fmt(anchor.price, d)} sebelum entry.`,
    `Harga bergerak lebih dari ${RULES.maxQuoteDriftAtr} × ATR14 (${fmt(RULES.maxQuoteDriftAtr * a, d)}) dari entry sebelum tersentuh.`,
    `Lewat ${new Date(until).toISOString().slice(0, 16).replace("T", " ")} UTC (${RULES.validCandles} candle ${s.timeframe}) atau data menjadi stale.`,
  ];
  const sc: Scenario = { side, entry, sl, tp, rr, valid_until: new Date(until).toISOString(), invalidation, reasons: [
    `Tren ${trend === "UP" ? "naik" : "turun"}: ${trendText}, close ${fmt(C, d)} ${side === "BUY" ? "di atas" : "di bawah"} EMA50 dan EMA50 ${side === "BUY" ? "naik" : "turun"} dibanding ${RULES.slopeLookback} candle sebelumnya.`,
    `Entry = close candle tertutup terakhir ${fmt(entry, d)}, dekat ${anchorName} ${fmt(anchor.price, d)} (${anchor.time.slice(0, 16).replace("T", " ")} UTC).`,
    `SL ${fmt(sl, d)} = ${anchorName} ${side === "BUY" ? "−" : "+"} ${RULES.slBufferAtr} × ATR14 (${fmt(a, d)}).`,
    `TP ${fmt(tp, d)} = ${targetName} swing ${fmt(target.price, d)} (${target.time.slice(0, 16).replace("T", " ")} UTC); RR ${rr.toFixed(2)} dari level yang sudah dibulatkan.`,
  ] };
  return { ...out, scenario: cancelIfInvalid({ ...out, scenario: note(sc) }, now).scenario };
}

/** Re-checked whenever a scenario is shown: expired, stale data or a quote too far from (or beyond) the levels → WAIT. */
export function cancelIfInvalid(x: Analysis, now = Date.now()): Analysis {
  const s = x.scenario;
  if (s.side === "WAIT" || !x.indicators) return x;
  // drift only against a fresh quote
  const q = x.status === "FRESH" ? x.quote?.price : undefined, d = x.digits, drift = RULES.maxQuoteDriftAtr * x.indicators.atr14;
  const why = Date.parse(s.valid_until!) <= now ? `Skenario ${s.side} kedaluwarsa (berlaku sampai ${s.valid_until!.slice(0, 16).replace("T", " ")} UTC).`
    : x.status !== "FRESH" || !x.quote ? `Skenario ${s.side} dibatalkan: ${x.status_reason}`
    : q !== undefined && (s.side === "BUY" ? q <= s.sl! || q >= s.tp! : q >= s.sl! || q <= s.tp!) ? `Skenario ${s.side} dibatalkan: quote ${fmt(q, d)} sudah melewati SL atau TP.`
    : q !== undefined && Math.abs(q - s.entry!) > drift ? `Skenario ${s.side} dibatalkan: quote ${fmt(q, d)} sudah lebih dari ${fmt(drift, d)} (${RULES.maxQuoteDriftAtr} × ATR14) dari entry ${fmt(s.entry!, d)}.`
    : null;
  const code: WaitCode = Date.parse(s.valid_until!) <= now ? "EXPIRED" : x.status !== "FRESH" || !x.quote ? "DATA" : "MOVED";
  return why ? { ...x, scenario: { ...wait([why, ...s.reasons], code, s.invalidation), valid_until: s.valid_until } } : x;
}

// ---------- active assets (watchlist only, ranked inside comparable groups) ----------

export type Activity = { instrument: string; group: "crypto" | "fx_metal"; status: MarketSnapshot["status"]; mock: boolean; replay: string | null;
  snapshot_id: string; rules: string; fetched_at: string;
  change_pct_24h: number | null; quote_volume_24h: number | null; relative_volume: number | null; move_atr: number | null; trend_strength: number | null; note: string | null };

/**
 * Crypto: venue quote volume and 24h change; relative volume = last 24 H1 quote volume / mean of the earlier full days.
 * Forex/metals: |close − close 24 H1 ago| / ATR14 and |EMA20 − EMA50| / ATR14. No volume is shown for them (none central).
 */
export function activity(s: MarketSnapshot, a: Analysis): Activity {
  const crypto = s.group === "crypto", c = s.candles;
  const out: Activity = { instrument: s.instrument, group: crypto ? "crypto" : "fx_metal", status: s.status, mock: s.mock, replay: s.replay ?? null,
    snapshot_id: s.snapshot_id, rules: a.rules, fetched_at: s.fetched_at,
    change_pct_24h: crypto ? s.quote?.change_pct_24h ?? null : null, quote_volume_24h: crypto ? s.quote?.quote_volume_24h ?? null : null,
    relative_volume: null, move_atr: null, trend_strength: null, note: null };
  if (!["FRESH", "DELAYED", "CLOSED"].includes(s.status) || s.timeframe !== "H1") return { ...out, note: s.status_reason };
  if (s.issues.length) return { ...out, change_pct_24h: null, quote_volume_24h: null, note: `Data bermasalah, tidak diperingkat (${s.issues[0]}).` };
  if (crypto) {
    const qv = c.map((x) => x.qv ?? NaN), days = Math.floor(qv.length / 24);
    if (days >= 2 && qv.every(Number.isFinite)) {
      const sums = Array.from({ length: days }, (_, i) => qv.slice(qv.length - 24 * (i + 1), qv.length - 24 * i).reduce((x, y) => x + y, 0));
      const prior = sums.slice(1).reduce((x, y) => x + y, 0) / (days - 1);
      out.relative_volume = prior > 0 ? Math.round((sums[0] / prior) * 100) / 100 : null;
    } else out.note = "Data volume belum cukup untuk aktivitas relatif.";
  } else if (a.indicators && c.length > 24) {
    out.move_atr = Math.round((Math.abs(c.at(-1)!.c - c.at(-25)!.c) / a.indicators.atr14) * 100) / 100;
    out.trend_strength = Math.round((Math.abs(a.indicators.ema20 - a.indicators.ema50) / a.indicators.atr14) * 100) / 100;
  } else out.note = a.indicators ? "Candle belum cukup untuk ATR." : `Tidak diperingkat: ${a.scenario.reasons[0]}`;
  return out;
}
/** Each group ranked by its own measure; assets without enough data are listed last with the reason, never ranked. */
export function rankActivity(xs: Activity[]) {
  const by = (k: "relative_volume" | "move_atr") => (p: Activity, q: Activity) => (q[k] ?? -1) - (p[k] ?? -1);
  return { crypto: xs.filter((x) => x.group === "crypto").sort(by("relative_volume")), fx_metal: xs.filter((x) => x.group === "fx_metal").sort(by("move_atr")) };
}
