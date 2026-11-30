import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// D-99 market data (docs/phases/MARKET-SCENARIOS.md). Server only: provider keys never leave this module, public data is
// cached for every account (no conversation or preference ever enters a cache key), each provider has its own credit
// counter apart from the OpenAI/Brave ledger, and one failed request is never retried in the same call.

export type Tf = "M15" | "H1";
export const TF_MS: Record<Tf, number> = { M15: 15 * 60_000, H1: 60 * 60_000 };
export type Group = "metal" | "forex" | "crypto";
export type ProviderId = "twelvedata" | "binance";
export type Instrument = { symbol: string; name: string; group: Group; provider: ProviderId; venue: string; venueSymbol: string; currency: string; digits: number };

/** The whole MVP watchlist (7). Nothing outside it is scanned, ranked or priced. */
export const WATCHLIST: Instrument[] = [
  { symbol: "XAU/USD", name: "Gold", group: "metal", provider: "twelvedata", venue: "Twelve Data (agregat)", venueSymbol: "XAU/USD", currency: "USD", digits: 2 },
  { symbol: "XAG/USD", name: "Silver", group: "metal", provider: "twelvedata", venue: "Twelve Data (agregat)", venueSymbol: "XAG/USD", currency: "USD", digits: 3 },
  { symbol: "EUR/USD", name: "Euro/Dollar", group: "forex", provider: "twelvedata", venue: "Twelve Data (agregat)", venueSymbol: "EUR/USD", currency: "USD", digits: 5 },
  { symbol: "GBP/USD", name: "Pound/Dollar", group: "forex", provider: "twelvedata", venue: "Twelve Data (agregat)", venueSymbol: "GBP/USD", currency: "USD", digits: 5 },
  { symbol: "USD/JPY", name: "Dollar/Yen", group: "forex", provider: "twelvedata", venue: "Twelve Data (agregat)", venueSymbol: "USD/JPY", currency: "JPY", digits: 3 },
  { symbol: "BTC/USDT", name: "Bitcoin", group: "crypto", provider: "binance", venue: "Binance Spot", venueSymbol: "BTCUSDT", currency: "USDT", digits: 2 },
  { symbol: "ETH/USDT", name: "Ethereum", group: "crypto", provider: "binance", venue: "Binance Spot", venueSymbol: "ETHUSDT", currency: "USDT", digits: 2 },
];
export const instrumentOf = (symbol: string) => WATCHLIST.find((i) => i.symbol === symbol) ?? null;

/** Open time (ms, UTC); qv = quote-asset volume of the venue (Binance only; forex/metals have no central volume). */
export type Candle = { t: number; o: number; h: number; l: number; c: number; qv?: number };
/**
 * LAST_TRADE: the venue's last traded price (Binance lastPrice). PROVIDER_LAST: Twelve Data's latest aggregated quote, not a
 * trade on one venue and not a bid/ask. bid/ask only when the venue sends them (Binance book top); mid only from both.
 */
export type PriceType = "LAST_TRADE" | "PROVIDER_LAST";
export type Quote = { price: number; price_type: PriceType; bid: number | null; ask: number | null; mid: number | null; market_time: string;
  market_open: boolean | null; change_pct_24h: number | null; quote_volume_24h: number | null };
export type Freshness = "FRESH" | "DELAYED" | "STALE" | "CLOSED" | "UNSUPPORTED" | "ERROR" | "LIMITED" | "DISABLED";
export type RawSeries = { candles: Candle[]; quote: Quote | null };
export type MarketSnapshot = {
  snapshot_id: string; instrument: string; group: Group; provider: ProviderId; venue: string; currency: string; digits: number; timeframe: Tf;
  /** closed candles only, ascending; the forming one is dropped */ candles: Candle[]; forming_dropped: boolean;
  last_closed_at: string | null; quote: Quote | null; fetched_at: string; status: Freshness; status_reason: string;
  issues: string[]; /** demo data, never a real price */ mock: boolean;
};

export const CANDLES = 120; // EMA50 warm-up + 5 days of H1 for the activity baseline

/**
 * Closed, ordered, valid candles. Rejects (issues) duplicates, unordered or misaligned times, broken OHLC and gaps. A gap is
 * allowed only where the market is known to pause: forex/metals weekend (from Friday 20:00 UTC) and the one-hour daily break.
 * ponytail: no holiday calendar — a holiday gap is reported as a gap and the scenario WAITs (fail safe).
 */
export function validateCandles(raw: Candle[], tf: Tf, group: Group, now: number): { candles: Candle[]; issues: string[]; forming_dropped: boolean } {
  const step = TF_MS[tf], issues: string[] = [];
  const sorted = [...raw].sort((a, b) => a.t - b.t);
  if (sorted.some((c, i) => c.t !== raw[i].t)) issues.push("urutan candle dari provider tidak berurutan");
  const seen = new Set<number>(), out: Candle[] = [];
  for (const c of sorted) {
    if (seen.has(c.t)) { issues.push(`candle duplikat ${new Date(c.t).toISOString()}`); continue; }
    seen.add(c.t);
    if (c.t % step !== 0) { issues.push(`waktu candle tidak sejajar timeframe ${new Date(c.t).toISOString()}`); continue; }
    const ok = [c.o, c.h, c.l, c.c].every((x) => Number.isFinite(x) && x > 0) && c.l <= Math.min(c.o, c.c) && c.h >= Math.max(c.o, c.c);
    if (!ok) { issues.push(`OHLC tidak valid ${new Date(c.t).toISOString()}`); continue; }
    if (c.t > now) { issues.push(`timestamp di masa depan ${new Date(c.t).toISOString()}`); continue; }
    out.push(c);
  }
  const forming = out.length > 0 && out[out.length - 1].t + step > now;
  const closed = forming ? out.slice(0, -1) : out;
  for (let i = 1; i < closed.length; i++) {
    const from = closed[i - 1].t + step, to = closed[i].t;
    if (to === from) continue;
    const start = new Date(from), weekend = group !== "crypto" && (start.getUTCDay() === 5 && start.getUTCHours() >= 20 || start.getUTCDay() === 6);
    const dailyBreak = group !== "crypto" && to - from <= 60 * 60_000;
    if (!weekend && !dailyBreak) issues.push(`gap ${start.toISOString()} → ${new Date(to).toISOString()}`);
  }
  return { candles: closed, issues, forming_dropped: forming };
}

/**
 * FRESH: last closed candle ended within one interval (+2 min); DELAYED: within three; STALE beyond. A quote older than
 * 5 min (30 min) while the market is open degrades it to DELAYED (STALE). Market closed is CLOSED, never "fresh".
 */
export function freshness(candles: Candle[], quote: Quote | null, tf: Tf, now: number): { status: Freshness; reason: string } {
  if (!candles.length) return { status: "ERROR", reason: "Provider tidak mengirim candle tertutup." };
  if (quote?.market_open === false) return { status: "CLOSED", reason: `Market tutup menurut provider; harga terakhir ${quote.market_time}.` };
  const step = TF_MS[tf], age = now - (candles[candles.length - 1].t + step);
  const qAge = quote ? now - Date.parse(quote.market_time) : 0;
  if (age > 3 * step + 120_000 || qAge > 30 * 60_000) return { status: "STALE", reason: `Data terakhir terlalu lama (${Math.round(Math.max(age, qAge) / 60_000)} menit).` };
  if (age > step + 120_000 || qAge > 5 * 60_000) return { status: "DELAYED", reason: `Data tertunda sekitar ${Math.round(Math.max(age, qAge) / 60_000)} menit.` };
  return { status: "FRESH", reason: "Candle tertutup terakhir dan quote masih baru." };
}

export function buildSnapshot(inst: Instrument, tf: Tf, raw: RawSeries, fetchedAt: number, now: number, mock: boolean): MarketSnapshot {
  const v = validateCandles(raw.candles, tf, inst.group, now);
  const candles = v.candles.slice(-CANDLES);
  const fresh = freshness(candles, raw.quote, tf, now), status = fresh.status;
  let reason = fresh.reason;
  if (v.issues.some((x) => x.startsWith("gap") || x.startsWith("OHLC") || x.startsWith("candle duplikat")) && ["FRESH", "DELAYED"].includes(status))
    reason += " Kualitas data bermasalah (lihat catatan), skenario tidak dihitung.";
  const last = candles.at(-1);
  const id = createHash("sha256").update(JSON.stringify([inst.symbol, inst.provider, tf, candles.map((c) => [c.t, c.o, c.h, c.l, c.c]), raw.quote?.price ?? null])).digest("hex").slice(0, 16);
  return { snapshot_id: `mkt_${id}`, instrument: inst.symbol, group: inst.group, provider: inst.provider, venue: inst.venue, currency: inst.currency, digits: inst.digits,
    timeframe: tf, candles, forming_dropped: v.forming_dropped, last_closed_at: last ? new Date(last.t + TF_MS[tf]).toISOString() : null, quote: raw.quote,
    fetched_at: new Date(fetchedAt).toISOString(), status, status_reason: reason, issues: v.issues, mock };
}

export const failedSnapshot = (inst: Instrument, tf: Tf, status: Freshness, reason: string, now: number, mock = false): MarketSnapshot => ({
  snapshot_id: `mkt_none_${inst.venueSymbol.replace("/", "")}_${tf}`, instrument: inst.symbol, group: inst.group, provider: inst.provider, venue: inst.venue,
  currency: inst.currency, digits: inst.digits, timeframe: tf, candles: [], forming_dropped: false, last_closed_at: null, quote: null,
  fetched_at: new Date(now).toISOString(), status, status_reason: reason, issues: [], mock });

// ---------- adapters (one HTTP each, timeout, no retry) ----------

export class ProviderHttpError extends Error { constructor(public status: number, message: string, public retryAfterS?: number) { super(message); } }
type Fetch = typeof fetch;
const num = (x: unknown) => (x === null || x === undefined || x === "" ? NaN : Number(x));
const TIMEOUT_MS = 8_000;

async function getJson(fetcher: Fetch, url: string, headers: Record<string, string> = {}) {
  const res = await fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const retry = Number(res.headers.get("retry-after")) || undefined;
  if (!res.ok) throw new ProviderHttpError(res.status, `HTTP ${res.status}`, retry);
  return res.json();
}

/** Twelve Data /time_series (UTC, asc) + /quote. Errors may arrive as HTTP 200 with {status:"error", code}. 1 credit each. */
export function twelveData(key: string, fetcher: Fetch = fetch, base = "https://api.twelvedata.com") {
  const call = async (path: string) => {
    const j = await getJson(fetcher, `${base}${path}`, { Authorization: `apikey ${key}` });
    if (j?.status === "error") throw new ProviderHttpError(Number(j.code) || 500, String(j.message ?? "error").slice(0, 120));
    return j;
  };
  return {
    credits: 1,
    async candles(inst: Instrument, tf: Tf): Promise<Candle[]> {
      const j = await call(`/time_series?symbol=${encodeURIComponent(inst.venueSymbol)}&interval=${tf === "M15" ? "15min" : "1h"}&outputsize=${CANDLES + 1}&timezone=UTC&order=asc`);
      return (j.values ?? []).map((v: Record<string, string>) => ({ t: Date.parse(`${v.datetime.replace(" ", "T")}Z`), o: num(v.open), h: num(v.high), l: num(v.low), c: num(v.close) }));
    },
    async quote(inst: Instrument): Promise<Quote> {
      const j = await call(`/quote?symbol=${encodeURIComponent(inst.venueSymbol)}`);
      const at = Number(j.last_quote_at ?? j.timestamp);
      return { price: num(j.close), price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, // no bid/ask in /quote: none shown, none invented
        market_time: new Date(at * 1000).toISOString(), market_open: typeof j.is_market_open === "boolean" ? j.is_market_open : null,
        change_pct_24h: null, quote_volume_24h: null };
    },
  };
}

/** Binance public market data (no key): /api/v3/klines (weight 2) + /api/v3/ticker/24hr for one symbol (weight 2). */
export function binance(fetcher: Fetch = fetch, base = "https://data-api.binance.vision") {
  return {
    credits: 2,
    async candles(inst: Instrument, tf: Tf): Promise<Candle[]> {
      const rows: unknown[][] = await getJson(fetcher, `${base}/api/v3/klines?symbol=${inst.venueSymbol}&interval=${tf === "M15" ? "15m" : "1h"}&limit=${CANDLES + 1}`);
      return rows.map((r) => ({ t: Number(r[0]), o: num(r[1]), h: num(r[2]), l: num(r[3]), c: num(r[4]), qv: num(r[7]) }));
    },
    async quote(inst: Instrument): Promise<Quote> {
      const j = await getJson(fetcher, `${base}/api/v3/ticker/24hr?symbol=${inst.venueSymbol}`);
      const bid = num(j.bidPrice), ask = num(j.askPrice), both = bid > 0 && ask > 0 && ask >= bid;
      return { price: num(j.lastPrice), price_type: "LAST_TRADE", bid: both ? bid : null, ask: both ? ask : null, mid: both ? (bid + ask) / 2 : null,
        market_time: new Date(Number(j.closeTime)).toISOString(), market_open: null, change_pct_24h: num(j.priceChangePercent), quote_volume_24h: num(j.quoteVolume) };
    },
  };
}
export type Adapter = ReturnType<typeof binance>;

/** Deterministic demo series (DEMO label everywhere): a drifting wave per instrument, aligned to now, never a real price. */
export function mockAdapter(now: () => number = Date.now): Adapter {
  const BASE: Record<string, [number, number]> = { "XAU/USD": [2650, 1], "XAG/USD": [31, 1], "EUR/USD": [1.06, -1], "GBP/USD": [1.27, 0],
    "USD/JPY": [151, 1], "BTC/USDT": [96000, -1], "ETH/USDT": [3600, 1] };
  const series = (inst: Instrument, tf: Tf) => {
    const step = TF_MS[tf], end = Math.floor(now() / step) * step, [p0, drift] = BASE[inst.symbol];
    const vol = p0 * (tf === "H1" ? 0.0025 : 0.0012);
    return Array.from({ length: CANDLES + 1 }, (_, i) => {
      const k = i - CANDLES, mid = p0 + drift * vol * 0.35 * k + vol * 3 * Math.sin(k / 6) + vol * Math.sin(k * 1.7);
      const o = mid - vol * 0.3 * Math.sin(k), c = mid + vol * 0.3 * Math.sin(k);
      return { t: end + k * step, o, h: Math.max(o, c) + vol * 0.4, l: Math.min(o, c) - vol * 0.4, c, qv: inst.group === "crypto" ? 1e6 * (3 + Math.sin(k / 9) + (k > -24 ? 1 : 0)) : undefined };
    });
  };
  return {
    credits: 0,
    async candles(inst, tf) { return series(inst, tf); },
    async quote(inst) {
      const last = series(inst, "M15").at(-1)!, crypto = inst.group === "crypto";
      return { price: last.c, price_type: crypto ? "LAST_TRADE" : "PROVIDER_LAST", bid: null, ask: null, mid: null, market_time: new Date(now() - 30_000).toISOString(),
        market_open: crypto ? null : true, change_pct_24h: crypto ? 1.2 * (BASE[inst.symbol][1] || 1) : null, quote_volume_24h: crypto ? 4.2e9 : null };
    },
  };
}

// ---------- shared cache, de-duplication and provider limits ----------

export type MarketConfig = { enabled: boolean; killed: boolean; mock: boolean; twelveKey: string | null; binanceBase: string;
  limits: Record<ProviderId, { minute: number; day: number }> };
export function marketConfig(env: Record<string, string | undefined> = process.env): MarketConfig {
  const n = (v: string | undefined, d: number) => (v && Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return {
    enabled: env.MENTOR_MARKET_ENABLED === "on", // default OFF
    killed: env.MENTOR_MARKET_KILL === "on", // kill switch: no provider call, every view DISABLED
    mock: env.MENTOR_MARKET_MOCK === "1" && env.VERCEL_ENV !== "production", // demo data never on Production
    twelveKey: env.TWELVE_DATA_API_KEY || null,
    binanceBase: env.MENTOR_MARKET_BINANCE_BASE || "https://data-api.binance.vision",
    limits: { // provider credits/weights; separate from the USD5 OpenAI/Brave ceiling
      twelvedata: { minute: n(env.MENTOR_MARKET_TWELVE_MINUTE_CAP, 7), day: n(env.MENTOR_MARKET_TWELVE_DAY_CAP, 700) },
      binance: { minute: n(env.MENTOR_MARKET_BINANCE_MINUTE_CAP, 600), day: n(env.MENTOR_MARKET_BINANCE_DAY_CAP, 50_000) },
    },
  };
}

type Entry = { at: number; until: number; value: RawSeries };
const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<MarketSnapshot>>();
export const resetMarketMemory = () => { memory.clear(); inflight.clear(); };
/** Candles stay valid until the next candle closes (+20 s for the provider to publish it); quotes for one minute. */
const ttlFor = (tf: Tf, now: number) => Math.max(60_000, Math.ceil(now / TF_MS[tf]) * TF_MS[tf] + 20_000 - now);

export type MarketDeps = { cfg: MarketConfig; db?: SupabaseClient | null; adapters?: Partial<Record<ProviderId, Adapter>>; now?: () => number;
  log?: (line: object) => void };

/** Atomic credit take (minute and UTC-day windows + provider cool-down) in the DB, shared by every instance. */
async function take(deps: MarketDeps, provider: ProviderId, credits: number): Promise<string> {
  if (!credits) return "OK";
  if (!deps.db) return "OK"; // ponytail: without a DB (unit tests) limits are not enforced; every deployment passes the DB
  const l = deps.cfg.limits[provider];
  const { data, error } = await deps.db.rpc("mentor_market_take", { p_provider: provider, p_credits: credits, p_minute_cap: l.minute, p_day_cap: l.day });
  return error ? "UNAVAILABLE" : String(data);
}
async function block(deps: MarketDeps, provider: ProviderId, seconds: number) {
  await deps.db?.rpc("mentor_market_block", { p_provider: provider, p_seconds: Math.min(Math.max(seconds, 60), 3600) });
}

const LIMIT_TEXT: Record<string, string> = { MINUTE: "Batas permintaan per menit provider tercapai; coba lagi sebentar lagi.",
  DAY: "Batas harian provider data market tercapai; data diperbarui lagi besok (UTC).", BLOCKED: "Provider sedang membatasi permintaan (429); jeda otomatis berjalan.",
  UNAVAILABLE: "Penghitung batas provider tidak dapat dibaca; data tidak diambil." };

/** One snapshot from cache, or one de-duplicated fetch (candles + quote) under the provider's limits. */
export async function getSnapshot(symbol: string, tf: Tf, deps: MarketDeps): Promise<MarketSnapshot> {
  const now = (deps.now ?? Date.now)(), inst = instrumentOf(symbol);
  if (!inst) return failedSnapshot({ symbol, name: symbol, group: "forex", provider: "twelvedata", venue: "-", venueSymbol: symbol, currency: "-", digits: 2 }, tf,
    "UNSUPPORTED", `${symbol} tidak ada di watchlist MVP.`, now);
  if (!deps.cfg.enabled || deps.cfg.killed) return failedSnapshot(inst, tf, "DISABLED", "Data market sedang dimatikan.", now);
  const adapter = deps.cfg.mock ? mockAdapter(deps.now) : deps.adapters?.[inst.provider]
    ?? (inst.provider === "binance" ? binance(fetch, deps.cfg.binanceBase) : deps.cfg.twelveKey ? twelveData(deps.cfg.twelveKey) : null);
  if (!adapter) return failedSnapshot(inst, tf, "UNSUPPORTED", "Kredensial Twelve Data belum dikonfigurasi di server.", now);
  const key = `${deps.cfg.mock ? "mock" : inst.provider}:${inst.venueSymbol}:${tf}`;
  const hit = memory.get(key);
  if (hit && hit.until > now) return buildSnapshot(inst, tf, hit.value, hit.at, now, deps.cfg.mock);
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    if (deps.db && !deps.cfg.mock) {
      const { data } = await deps.db.from("mentor_market_cache").select("payload, fetched_at").eq("key", key).gt("expires_at", new Date(now).toISOString()).maybeSingle();
      if (data) {
        const at = Date.parse(data.fetched_at);
        memory.set(key, { at, until: now + 30_000, value: data.payload as RawSeries });
        return buildSnapshot(inst, tf, data.payload as RawSeries, at, now, false);
      }
    }
    const t = await take(deps, inst.provider, adapter.credits * 2);
    if (t !== "OK") return failedSnapshot(inst, tf, "LIMITED", LIMIT_TEXT[t] ?? LIMIT_TEXT.UNAVAILABLE, now, deps.cfg.mock);
    try {
      const [candles, quote] = await Promise.all([adapter.candles(inst, tf), adapter.quote(inst)]);
      const value = { candles, quote: Number.isFinite(quote.price) && quote.price > 0 ? quote : null };
      const at = (deps.now ?? Date.now)();
      memory.set(key, { at, until: at + ttlFor(tf, at), value });
      if (deps.db && !deps.cfg.mock) await deps.db.from("mentor_market_cache").upsert({ key, payload: value, fetched_at: new Date(at).toISOString(),
        expires_at: new Date(at + ttlFor(tf, at)).toISOString() }).then(() => {}, () => {}); // cache write failure: still answer from this fetch
      deps.log?.({ event: "mentor_market_fetch", provider: inst.provider, symbol: inst.symbol, tf, status: "OK", credits: adapter.credits * 2 });
      return buildSnapshot(inst, tf, value, at, (deps.now ?? Date.now)(), deps.cfg.mock);
    } catch (e) {
      const status = e instanceof ProviderHttpError ? e.status : 0;
      if ([429, 418].includes(status)) await block(deps, inst.provider, (e as ProviderHttpError).retryAfterS ?? 120).catch(() => {});
      deps.log?.({ event: "mentor_market_fetch", provider: inst.provider, symbol: inst.symbol, tf, status: "FAILED", http: status || null,
        error: e instanceof Error ? e.name : "unknown" });
      const reason = [429, 418].includes(status) ? LIMIT_TEXT.BLOCKED : status === 401 || status === 403 ? "Provider menolak kredensial atau paket tidak mencakup instrumen ini."
        : status === 451 ? "Provider tidak melayani lokasi server ini." : e instanceof Error && e.name === "TimeoutError" ? "Provider tidak merespons (timeout)." : "Provider data market gagal merespons.";
      return failedSnapshot(inst, tf, [429, 418].includes(status) ? "LIMITED" : "ERROR", reason, now, deps.cfg.mock);
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/**
 * Who may use market data on this server. Flag off → nobody (the chat keeps its old paths). Beta permit → an active invited
 * account that gave consent (the same mentor_beta_state the AI path reads). Owner Production and local/test → the session.
 */
export async function marketAccess(db: SupabaseClient, userId: string, liveScope: string | null | undefined, cfg = marketConfig()): Promise<MarketDeps | null> {
  if (!cfg.enabled) return null;
  if (liveScope === "beta") {
    const { data, error } = await db.rpc("mentor_beta_state", { p_user: userId });
    if (error || !data?.member || !data.consented_at) return null;
  }
  return { cfg, db, log: (line) => console.log(JSON.stringify(line)) };
}
