import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { productionTarget } from "../core/production-target";

// D-99 market data (docs/phases/MARKET-SCENARIOS.md). Server only: provider keys never leave this module, public data is
// cached for every account (no conversation or preference ever enters a cache key), each provider has its own credit
// counter apart from the OpenAI/Brave ledger, and one failed request is never retried in the same call.

export type Tf = "M15" | "H1" | "H4" | "D1";
export const TFS: Tf[] = ["M15", "H1", "H4", "D1"];
export const TF_MS: Record<Tf, number> = { M15: 15 * 60_000, H1: 60 * 60_000, H4: 4 * 60 * 60_000, D1: 24 * 60 * 60_000 };
export const TF_LABEL: Record<Tf, string> = { M15: "15 menit", H1: "1 jam", H4: "4 jam", D1: "harian" };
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
  /** REPLAY: recorded real provider responses played back offline; the recording time (original timestamps kept) */ replay?: string | null;
};

export const CANDLES = 120; // EMA50 warm-up + 5 days of H1 for the activity baseline

/**
 * Closed, ordered, valid candles. Reports (issues) duplicates, unordered or misaligned times, broken OHLC, future times and gaps.
 * No gap is excused: no provider/instrument session schedule (weekend, daily break, holiday) has been verified, so every
 * missing candle is an unverified gap, shown with its reason, and blocks the scenario and the ranking (fail safe).
 * ponytail: forex/metals windows that span a weekend therefore WAIT until a verified session schedule is added per provider.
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
    issues.push(`gap ${new Date(from).toISOString()} → ${new Date(to).toISOString()} (belum terverifikasi: jadwal sesi provider/instrumen belum diverifikasi)`);
  }
  return { candles: closed, issues, forming_dropped: forming };
}

export const QUOTE_TTL_MS = 60_000; // contract: a quote is served from cache for at most 60 s
const QUOTE_SKEW_MS = 60_000; // a provider time further ahead than this is invalid
/**
 * FRESH only when the last closed candle ended within one interval (+2 min) AND a valid quote is at most 60 s old.
 * DELAYED: candle within three intervals / quote within 30 min; STALE beyond. A missing, unparsable, non-positive or future
 * quote is ERROR (prices and candles may be shown, no scenario). Market closed is CLOSED. Only FRESH is actionable.
 */
export function freshness(candles: Candle[], quote: Quote | null, tf: Tf, now: number, quoteError?: string): { status: Freshness; reason: string } {
  if (!candles.length) return { status: "ERROR", reason: "Provider tidak mengirim candle tertutup." };
  // Twelve Data's last_quote_at is the OPEN of the last 1-minute candle (docs), so its price is current to that minute's end:
  // the age is measured from there (real smoke 30 Nov 2026: a fresh 60 s cache hit was reported 63 s old). Future check unchanged.
  const qt = quote ? Date.parse(quote.market_time) : NaN, qFrom = quote?.price_type === "PROVIDER_LAST" ? Math.min(qt + 60_000, now) : qt;
  if (!quote || !(Number.isFinite(quote.price) && quote.price > 0)) return { status: "ERROR", reason: quoteError ?? "Quote tidak tersedia atau tidak valid; skenario tidak dihitung." };
  if (!Number.isFinite(qt) || qt > now + QUOTE_SKEW_MS) return { status: "ERROR", reason: "Timestamp quote tidak valid atau di masa depan; skenario tidak dihitung." };
  if (quote.market_open === false) return { status: "CLOSED", reason: `Market tutup menurut provider; harga terakhir ${quote.market_time}.` };
  const step = TF_MS[tf], age = now - (candles[candles.length - 1].t + step), qAge = Math.max(0, now - qFrom);
  if (age > 3 * step + 120_000 || qAge > 30 * 60_000) return { status: "STALE", reason: `Data terakhir terlalu lama (${Math.round(Math.max(age, qAge) / 60_000)} menit).` };
  if (age > step + 120_000 || qAge > QUOTE_TTL_MS) return { status: "DELAYED", reason: `Data tertunda (candle ${Math.round(Math.max(0, age) / 60_000)} menit, quote ${Math.round(qAge / 1000)} detik); skenario tidak dihitung.` };
  return { status: "FRESH", reason: "Candle tertutup terakhir dan quote masih baru." };
}

export function buildSnapshot(inst: Instrument, tf: Tf, raw: RawSeries, fetchedAt: number, now: number, mock: boolean, quoteError?: string): MarketSnapshot {
  const v = validateCandles(raw.candles, tf, inst.group, now);
  const candles = v.candles.slice(-CANDLES);
  const fresh = freshness(candles, raw.quote, tf, now, quoteError), status = fresh.status;
  let reason = fresh.reason;
  if (v.issues.length) reason += " Kualitas data bermasalah (lihat catatan): skenario dan peringkat tidak dihitung.";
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

/**
 * Provider-native intervals only (no own aggregation), from the official docs (30 Nov 2026):
 * - Twelve Data lists 15min/1h/4h/1day, but 1day bars are "returned in the Exchange local time" with the timezone parameter
 *   ignored and no exchange/day boundary documented for forex/metals, so daily is NOT enabled for Twelve Data. 4h bars come
 *   back in UTC (timezone=UTC); their alignment is not documented, so a bar that is not on a 4-hour UTC boundary is reported
 *   as a data issue (blocks the scenario) instead of being shifted.
 * - Binance lists 15m/1h/4h/1d; with the default timeZone 0 intervals are interpreted in UTC, so a 1d bar is the UTC day.
 */
export const PROVIDER_TF: Record<ProviderId, Partial<Record<Tf, string>>> = {
  twelvedata: { M15: "15min", H1: "1h", H4: "4h" },
  binance: { M15: "15m", H1: "1h", H4: "4h", D1: "1d" },
};
export const supports = (inst: Instrument, tf: Tf) => Boolean(PROVIDER_TF[inst.provider][tf]);

/** plan: the provider said the account's plan does not include this symbol (Twelve Data answers HTTP 404 with an upgrade message). */
export class ProviderHttpError extends Error { constructor(public status: number, message: string, public retryAfterS?: number, public plan = false) { super(message); } }
const PLAN_REFUSAL = /available starting with|upgrad(e|ing) (your|now)|not available (on|with) your (current )?plan/i;
type Fetch = typeof fetch;
const num = (x: unknown) => (x === null || x === undefined || x === "" ? NaN : Number(x));
const TIMEOUT_MS = 8_000;

async function getJson(fetcher: Fetch, url: string, headers: Record<string, string> = {}) {
  const res = await fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const retry = Number(res.headers.get("retry-after")) || undefined;
  if (!res.ok) {
    const msg = String((await res.json().catch(() => null))?.message ?? "").slice(0, 160);
    throw new ProviderHttpError(res.status, msg || `HTTP ${res.status}`, retry, PLAN_REFUSAL.test(msg));
  }
  return res.json();
}

/** Twelve Data /time_series (UTC, asc) + /quote. Errors may arrive as HTTP 200 with {status:"error", code}. 1 credit each. */
export function twelveData(key: string, fetcher: Fetch = fetch, base = "https://api.twelvedata.com") {
  const call = async (path: string) => {
    const j = await getJson(fetcher, `${base}${path}`, { Authorization: `apikey ${key}` });
    if (j?.status === "error") { const msg = String(j.message ?? "error").slice(0, 160); throw new ProviderHttpError(Number(j.code) || 500, msg, undefined, PLAN_REFUSAL.test(msg)); }
    return j;
  };
  return {
    credits: 1,
    async candles(inst: Instrument, tf: Tf): Promise<Candle[]> {
      const j = await call(`/time_series?symbol=${encodeURIComponent(inst.venueSymbol)}&interval=${PROVIDER_TF.twelvedata[tf]}&outputsize=${CANDLES + 1}&timezone=UTC&order=asc`);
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
      const rows: unknown[][] = await getJson(fetcher, `${base}/api/v3/klines?symbol=${inst.venueSymbol}&interval=${PROVIDER_TF.binance[tf]}&limit=${CANDLES + 1}`);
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
    const vol = p0 * { M15: 0.0012, H1: 0.0025, H4: 0.005, D1: 0.012 }[tf];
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

export type MarketConfig = { enabled: boolean; killed: boolean; mock: boolean; localReal: boolean; replay: string | null;
  /** "SYMBOL:TF" pairs served at all (chat, Market panel, Aset aktif); anything else is UNSUPPORTED before any cache or request */ scope: string[]; twelveKey: string | null; binanceBase: string;
  limits: Record<ProviderId, { minute: number; day: number }> };
const pairs = (insts: Instrument[]) => insts.flatMap((i) => TFS.filter((tf) => supports(i, tf)).map((tf) => `${i.symbol}:${tf}`));
/** Release scope (owner decision): gold, EUR/USD and BTC on every supported timeframe. MENTOR_MARKET_SCOPE narrows it; "all" = whole watchlist. */
export const RELEASE_SCOPE = pairs(WATCHLIST.filter((i) => ["XAU/USD", "EUR/USD", "BTC/USDT"].includes(i.symbol)));
const ALL_SCOPE = pairs(WATCHLIST); // never an unsupported provider interval
const scopeOf = (v: string | undefined) => {
  if (v?.trim() === "all") return ALL_SCOPE;
  const picked = (v ?? "").split(",").map((x) => x.trim().toUpperCase()).filter((x) => ALL_SCOPE.includes(x));
  return picked.length ? [...new Set(picked)] : RELEASE_SCOPE; // unset or nothing valid → the release scope, never wider
};
export const inScope = (cfg: Pick<MarketConfig, "scope">, symbol: string, tf: Tf) => cfg.scope.includes(`${symbol}:${tf}`);
const replayFile = (env: Record<string, string | undefined>) => {
  const f = env.MENTOR_MARKET_REPLAY;
  return f && !env.VERCEL_ENV && /^tests\/fixtures\/market\/[\w.-]+\.json$/.test(f) ? f : null;
};
export function marketConfig(env: Record<string, string | undefined> = process.env): MarketConfig {
  const n = (v: string | undefined, d: number) => (v && Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return {
    enabled: env.MENTOR_MARKET_ENABLED === "on", // default OFF
    killed: env.MENTOR_MARKET_KILL === "on", // kill switch: no provider call, every view DISABLED
    mock: env.MENTOR_MARKET_MOCK === "1" && !env.VERCEL_ENV && !replayFile(env), // demo data only off Vercel (never Preview/Production)
    scope: scopeOf(env.MENTOR_MARKET_SCOPE),
    replay: replayFile(env), // local REPLAY of recorded payloads (never on Vercel, only files under tests/fixtures/market)
    localReal: env.MENTOR_MARKET_LOCAL_REAL === "1" && !env.VERCEL_ENV, // local integration test with real provider data (never hosted)
    twelveKey: env.TWELVE_DATA_API_KEY || null,
    binanceBase: env.MENTOR_MARKET_BINANCE_BASE || "https://data-api.binance.vision",
    limits: { // provider credits/weights; separate from the USD5 OpenAI/Brave ceiling
      twelvedata: { minute: n(env.MENTOR_MARKET_TWELVE_MINUTE_CAP, 7), day: n(env.MENTOR_MARKET_TWELVE_DAY_CAP, 700) },
      binance: { minute: n(env.MENTOR_MARKET_BINANCE_MINUTE_CAP, 600), day: n(env.MENTOR_MARKET_BINANCE_DAY_CAP, 50_000) },
    },
  };
}

type Entry = { at: number; until: number; value: unknown };
const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<Fetched<unknown>>>();
export const resetMarketMemory = () => { memory.clear(); inflight.clear(); };
/** Candles stay valid until the next candle closes (+20 s for the provider to publish it), at least 60 s. */
const candleTtl = (tf: Tf, now: number) => Math.max(60_000, Math.ceil(now / TF_MS[tf]) * TF_MS[tf] + 20_000 - now);
type Fetched<T> = { ok: true; value: T; at: number } | { ok: false; status: Freshness; reason: string };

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

/**
 * One cached value with its OWN expiry: memory → shared DB row (expiry kept as written, never extended) → one de-duplicated
 * provider call under the provider's limits. Candles and quotes are separate entries (candle TTL vs 60 s quote TTL).
 */
async function cached<T>(deps: MarketDeps, inst: Instrument, key: string, ttl: (at: number) => number, credits: number, fetcher: () => Promise<T>): Promise<Fetched<T>> {
  const now = (deps.now ?? Date.now)(), hit = memory.get(key);
  if (hit && hit.until > now) return { ok: true, value: hit.value as T, at: hit.at };
  const running = inflight.get(key);
  if (running) return running as Promise<Fetched<T>>;
  const p = (async (): Promise<Fetched<T>> => {
    const shared = deps.db && !deps.cfg.mock && !deps.cfg.replay; // demo/replay never touch the shared cache
    if (shared) {
      const { data } = await deps.db!.from("mentor_market_cache").select("payload, fetched_at, expires_at").eq("key", key).gt("expires_at", new Date(now).toISOString()).maybeSingle();
      if (data) {
        const e = { at: Date.parse(data.fetched_at), until: Date.parse(data.expires_at), value: data.payload };
        memory.set(key, e);
        return { ok: true, value: e.value as T, at: e.at };
      }
    }
    const t = await take(deps, inst.provider, credits);
    if (t !== "OK") return { ok: false, status: "LIMITED", reason: LIMIT_TEXT[t] ?? LIMIT_TEXT.UNAVAILABLE };
    try {
      const value = await fetcher(), at = (deps.now ?? Date.now)(), until = at + ttl(at);
      memory.set(key, { at, until, value });
      if (shared) await deps.db!.from("mentor_market_cache").upsert({ key, payload: value, fetched_at: new Date(at).toISOString(), expires_at: new Date(until).toISOString() })
        .then(() => {}, () => {}); // cache write failure: still answer from this fetch
      deps.log?.({ event: "mentor_market_fetch", provider: inst.provider, key, status: "OK", credits });
      return { ok: true, value, at };
    } catch (e) {
      const status = e instanceof ProviderHttpError ? e.status : 0;
      if ([429, 418].includes(status)) await block(deps, inst.provider, (e as ProviderHttpError).retryAfterS ?? 120).catch(() => {});
      deps.log?.({ event: "mentor_market_fetch", provider: inst.provider, key, status: "FAILED", http: status || null, error: e instanceof Error ? e.name : "unknown" });
      if (e instanceof ProviderHttpError && e.message.startsWith("REPLAY")) return { ok: false, status: "UNSUPPORTED", reason: "REPLAY: tidak ada rekaman respons provider untuk instrumen/timeframe ini." };
      if (e instanceof ProviderHttpError && e.plan) return { ok: false, status: "UNSUPPORTED", reason: "Paket provider yang dipakai tidak mencakup instrumen ini (provider meminta paket lebih tinggi); tidak ada harga atau candle yang ditampilkan." };
      const reason = [429, 418].includes(status) ? LIMIT_TEXT.BLOCKED : status === 401 || status === 403 ? "Provider menolak kredensial atau paket tidak mencakup instrumen ini."
        : status === 451 ? "Provider tidak melayani lokasi server ini." : e instanceof Error && e.name === "TimeoutError" ? "Provider tidak merespons (timeout)." : "Provider data market gagal merespons.";
      return { ok: false, status: [429, 418].includes(status) ? "LIMITED" : "ERROR", reason };
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// ---------- REPLAY (local only): recorded responses served to the real adapters, original timestamps kept ----------
type Recording = { responses: Record<string, { path: string; fetched_at: string; status: number; body: unknown }> };
const recordings = new Map<string, Recording>();
const recording = (file: string) => {
  if (!recordings.has(file)) recordings.set(file, JSON.parse(readFileSync(file, "utf8")) as Recording);
  return Object.values(recordings.get(file)!.responses);
};
/** Answers exactly the recorded request (same path and query) or a REPLAY 404; never touches the network. */
export function replayFetch(file: string): typeof fetch {
  return (async (url: string | URL | Request) => {
    const u = new URL(String(url)), wanted = `${u.pathname.slice(1)}${u.search}`, rec = recording(file).find((r) => r.path === wanted);
    return rec ? new Response(JSON.stringify(rec.body), { status: rec.status, headers: { "content-type": "application/json" } })
      : new Response(JSON.stringify({ status: "error", code: 404, message: "REPLAY: tidak ada rekaman untuk permintaan ini." }), { status: 404 });
  }) as typeof fetch;
}
/** The instrument's own recorded fetch time (+1 s): freshness and expiry are judged as when the response arrived. */
export function replayClock(file: string, symbol: string): number | null {
  const inst = instrumentOf(symbol);
  if (!inst) return null;
  const q = inst.provider === "binance" ? `ticker/24hr?symbol=${inst.venueSymbol}` : `quote?symbol=${encodeURIComponent(inst.venueSymbol)}`;
  const rec = recording(file).find((r) => r.path.endsWith(q));
  return rec ? Date.parse(rec.fetched_at) + 1_000 : null;
}

/** Candles and quote from their own caches; a quote that cannot be refreshed leaves the candles visible with an honest status. */
export async function getSnapshot(symbol: string, tf: Tf, deps: MarketDeps): Promise<MarketSnapshot> {
  const now = (deps.now ?? Date.now)(), inst = instrumentOf(symbol);
  if (!inst) return failedSnapshot({ symbol, name: symbol, group: "forex", provider: "twelvedata", venue: "-", venueSymbol: symbol, currency: "-", digits: 2 }, tf,
    "UNSUPPORTED", `${symbol} tidak ada di watchlist MVP.`, now);
  if (!deps.cfg.enabled || deps.cfg.killed) return failedSnapshot(inst, tf, "DISABLED", "Data market sedang dimatikan.", now);
  if (!supports(inst, tf)) return failedSnapshot(inst, tf, "UNSUPPORTED", `Timeframe ${TF_LABEL[tf]} untuk ${inst.symbol} belum didukung: batas hari candle harian dari provider belum terdokumentasi. Pilihan: ${TFS.filter((t) => supports(inst, t)).map((t) => TF_LABEL[t]).join(", ")}.`, now);
  if (!inScope(deps.cfg, inst.symbol, tf)) return failedSnapshot(inst, tf, "UNSUPPORTED", "Belum termasuk cakupan rilis saat ini.", now);
  const replay = deps.cfg.replay, played = replay ? (inst.provider === "binance" ? binance(replayFetch(replay)) : twelveData("replay", replayFetch(replay))) : null;
  const adapter = played ? { ...played, credits: 0 } : deps.cfg.mock ? mockAdapter(deps.now) : deps.adapters?.[inst.provider]
    ?? (inst.provider === "binance" ? binance(fetch, deps.cfg.binanceBase) : deps.cfg.twelveKey ? twelveData(deps.cfg.twelveKey) : null);
  if (!adapter) return failedSnapshot(inst, tf, "UNSUPPORTED", "Kredensial Twelve Data belum dikonfigurasi di server.", now);
  const base = `${replay ? "replay" : deps.cfg.mock ? "mock" : inst.provider}:${inst.venueSymbol}`;
  const [c, q] = await Promise.all([
    cached(deps, inst, `${base}:${tf}`, (at) => candleTtl(tf, at), adapter.credits, () => adapter.candles(inst, tf)),
    cached(deps, inst, `${base}:Q`, () => QUOTE_TTL_MS, adapter.credits, () => adapter.quote(inst)),
  ]);
  const played_at = replay ? replayClock(replay, symbol) : null, tag = replay ? { replay: new Date(played_at ? played_at - 1_000 : now).toISOString() } : {}; // label = recorded time
  if (!c.ok) return { ...failedSnapshot(inst, tf, c.status, c.reason, now, deps.cfg.mock), ...tag };
  return { ...buildSnapshot(inst, tf, { candles: c.value, quote: q.ok ? q.value : null }, c.at, (deps.now ?? Date.now)(), deps.cfg.mock,
    q.ok ? undefined : `Quote gagal diperbarui: ${q.reason} Skenario tidak dihitung.`), ...tag };
}
/**
 * Who may use market data (fail closed). Flag off → nobody (the chat keeps its old paths). Then, by the permit this request got:
 * - hosted permits (beta, production) first need the account in MENTOR_MARKET_ACCOUNT_IDS (internal use only);
 * - beta: the BETA scope enabled (kill switch/end date) AND an active invited member AND that member's consent;
 * - production (owner path): an allowed member id AND the Production scope enabled AND consent;
 * - any other permit (preview, local AI smoke/trial) → no market path;
 * - no permit: hosted (VERCEL_ENV set) → nobody; local → only an explicit opt-in: demo (MENTOR_MARKET_MOCK=1) or real provider
 *   data for a local integration test (MENTOR_MARKET_LOCAL_REAL=1) or a REPLAY of recorded payloads (MENTOR_MARKET_REPLAY);
 *   none of them ever applies on Vercel.
 */
/** MENTOR_MARKET_ACCOUNT_IDS: comma-separated user ids of internal accounts allowed to see market data when hosted. */
export const marketAccountIds = (env: Record<string, string | undefined>) => (env.MENTOR_MARKET_ACCOUNT_IDS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
export async function marketAccess(db: SupabaseClient, userId: string, live: { scope: string } | null | undefined,
  cfg = marketConfig(), env: Record<string, string | undefined> = process.env): Promise<MarketDeps | null> {
  if (!cfg.enabled || !userId) return null;
  const deps = { cfg, db, log: (line: object) => console.log(JSON.stringify(line)) };
  // Data licence covers internal company use only (owner statement, 30 Nov 2026): hosted permits also need the account on the
  // internal market list. A new beta account never gets market data by joining the beta. Empty list = nobody.
  if ((live?.scope === "beta" || live?.scope === "production") && !marketAccountIds(env).includes(userId.toLowerCase())) return null;
  if (live?.scope === "beta") {
    const { data, error } = await db.rpc("mentor_beta_state", { p_user: userId });
    return !error && data?.enabled === true && data.member === true && data.consented_at ? deps : null;
  }
  if (live?.scope === "production") {
    if (!productionTarget(env)?.memberIds.includes(userId.toLowerCase())) return null;
    const { data, error } = await db.rpc("mentor_production_state", { p_owner: userId });
    return !error && data?.enabled === true && data.consented_at ? deps : null;
  }
  if (live || env.VERCEL_ENV) return null;
  return cfg.mock || cfg.localReal || cfg.replay ? deps : null;
}
