# D-99 Market & Trading Scenarios (MVP) — 30 November 2026

Status: implemented locally with mock/fixture data. **Not live**: no real Twelve Data or Binance call has been made, no deploy, no Production change.

## 1. Data
- Watchlist (7, nothing else is scanned): XAU/USD, XAG/USD, EUR/USD, GBP/USD, USD/JPY (Twelve Data, aggregated quote), BTC/USDT, ETH/USDT (Binance Spot public market data). Timeframes M15, H1.
- One provider per instrument for candles **and** quote. Price types are separate: `LAST_TRADE` (Binance lastPrice; bid/ask/mid only when Binance sends both), `PROVIDER_LAST` (Twelve Data latest aggregated quote; no bid/ask, none invented).
- Snapshot contract (`src/mentor/market/data.ts`): instrument, provider/venue, currency, digits, timeframe, closed candles, last_closed_at, quote (price type, market time, market_open), fetched_at, status, reason, data issues, `mock`.
- Candle checks: order, duplicates, OHLC validity, alignment, future time, forming candle dropped, gaps. No gap is excused: no session schedule (weekend, daily break, holiday) is verified for any provider/instrument, so every missing candle is an unverified gap with its reason, and any data issue blocks the scenario and the active-asset ranking. **Limitation:** a forex/metals window that spans a weekend therefore WAITs (H1 ≈ 5 days ⇒ usually), and the forex/metals ranking is usually blocked, until a verified per-provider session schedule is added.
- Status: FRESH (last closed candle ≤1 interval + 2 min old AND a valid quote ≤60 s old), DELAYED (≤3 intervals, quote ≤30 min), STALE, CLOSED (provider says market closed), ERROR (no candles; quote missing, invalid, future-dated or not refreshed), UNSUPPORTED, LIMITED (provider cap or 429), DISABLED (flag/kill switch). Only FRESH is actionable.
- Cache: in-memory per instance + `mentor_market_cache` (public data only). Candles `provider:symbol:tf` until the next candle close + 20 s (min 60 s); quote `provider:symbol:Q` 60 s. A shared-row hit keeps its own `expires_at`. Concurrent requests share one fetch. Panels load on click; no client polling or cron; the card's expiry label follows the local clock.
- Limits: `mentor_market_take` (minute + UTC-day credits) and `mentor_market_block` (cool-down after 429/418, Retry-After, 60–3600 s). One HTTP per call, 8 s timeout, no retry. Separate from the USD5 OpenAI/Brave ceiling.

## 2. Rule set `mkt-rules-1` (`src/mentor/market/analysis.ts`)
Computed on closed candles only (≥60), one fixed rule, no optimisation, no win rate, no confidence.
1. Indicators: EMA20, EMA50 (SMA seed), ATR14 (Wilder).
2. Trend UP: EMA20 > EMA50, close > EMA50, EMA50 higher than 5 candles ago. DOWN mirrors. Else NEUTRAL → WAIT.
3. Swings: fractal pivot, 2 candles each side. Anchor = latest swing low below close (BUY) / swing high above close (SELL) within 30 candles. Target = latest opposite swing within 60 candles.
4. Setup: |close − anchor| ≤ 1.5 × ATR14. Entry = last closed close. SL = anchor ∓ 0.5 × ATR14. TP = target swing.
5. Rounding to instrument digits: entry nearest; BUY SL/TP down, SELL SL/TP up (conservative). Geometry BUY SL < entry < TP, SELL TP < entry < SL; RR from rounded levels; RR < 1.5 → WAIT.
6. Validity: 4 candles of the timeframe after the last closed candle. Cancelled (→ WAIT with reason) when expired, data not FRESH, quote beyond SL/TP, or the FRESH quote > 0.5 × ATR14 from entry. Invalidation also lists: candle close beyond the anchor before entry.
7. Any missing piece (trend, anchor, distance, target, RR, data quality) → WAIT with the concrete reason.

## 3. Active assets
Crypto (Binance H1): 24 h quote volume, 24 h change, relative volume = last 24 H1 quote volume / mean of earlier full days. Forex/metals: |close − close 24 H1 ago| / ATR14 and |EMA20 − EMA50| / ATR14; no volume shown. Ranked per group only. "Ramai diberitakan" is the separate news path.

## 4. Chat and UI
- `routeMarket`: price/scenario/active/compare questions on the watchlist; concept and news/cause questions keep their paths; follow-ups inherit instrument/timeframe only from the immediately preceding market turn and only when they still refer to it; explicit instrument/timeframe wins. IHSG/BEI price or scenario requests → honest "not available"; other IHSG/BEI questions → news (D-100).
- Deterministic answer + card without a model; all numbers come from the server. With "kenapa/jelaskan" a model may explain qualitatively (`market-s2`, beta TEXT quota). `checkMarketDraft` rejects any number, an instrument that is named but not cited, a side word that does not match every instrument the sentence is about, percentages/probability, live/TradingView claims and unknown refs. On failure the server text stays.
- UI: opening shortcuts Guide Me / Check My Analysis / Practice (Explain Chart remains in the mode panel and history); "Jelaskan chart ini" suggestion after an image is available fills the composer only; panels "Market" and "Aset aktif" in the chart column; scenario card with timeframe, times, entry/SL/TP/RR, reasons, invalidation, folded calculation details; DEMO label for mock data.

## 4b. Market access (fail closed)
Beta: BETA scope enabled + active member + consent. Production owner path: allowed member id + scope enabled + consent. Preview and other AI permits, and hosted requests without a permit: denied. Local without a permit: only the explicit demo (`MENTOR_MARKET_MOCK=1`, never on Vercel).

## 5. Beta admin
`/admin` (404 unless the session user is in `MENTOR_BETA_ADMIN_IDS`), API `/api/mentor/admin/beta`. The API calls the RPCs with the admin's own session client; `mentor_beta_admin_apply(p_op, p_email)` / `mentor_beta_admin_list()` (SECURITY DEFINER, search_path '', execute: `authenticated` only) take the caller from `auth.uid()` of that JWT — no identity parameter, so neither a body nor the service-role key can act as an admin. They re-check `mentor_beta_admins`, verified e-mail, ≤7 active (add and resume), and audit every admin call (refusals too) in `mentor_beta_admin_audit`; a non-admin is refused before any write. No e-mail/invitation; consent is still required by the user.

## 6. Setup required before any real test (owner)
1. Twelve Data plan and licence (docs checked 30 Nov 2026, no API call):
   - Commodities market data is "No" on Basic and "Yes" from Grow (https://twelvedata.com/pricing). XAU/USD sits in the Commodities catalog as "Gold Spot". XAG/USD is not named in the docs, so confirm it in `/commodities` with the key. Gold and silver therefore need Grow or higher; Basic covers only the three FX pairs.
   - Individual plans are licensed for personal or internal use. Showing data to app users needs a business plan with external display (Venture or higher, https://twelvedata.com/pricing-business.md). For 7 beta users this is a licensing decision for the owner, not a technical one.
   - Set `TWELVE_DATA_API_KEY` (server env only) and caps below the plan's per-minute limit. Paid plans have no daily cap.
1b. **Session schedule (blocker for forex/metals scenarios).** The docs define `/time_series` `datetime` as the bar open time; the adapter pins `timezone=UTC`, which matches. `/quote` `last_quote_at` is the last minute candle, and `is_market_open` is the current state only.
   - The docs give no trading hours, weekend close, daily break, DST rule, or holiday calendar for forex or metals.
   - `/market_state` and `/exchange_schedule` cover stock exchanges only. `/exchange_schedule` is also Ultra-only, 100 credits per call, and documents no holidays.
   - There is therefore no evidence to excuse any gap, so the D-99 rule stays: every gap blocks.
   - To unblock, either get Twelve Data to state in writing the per-symbol session, break, DST and holiday rules for XAU/USD, XAG/USD, EUR/USD, GBP/USD and USD/JPY, or switch forex/metals to a source whose official documentation publishes a per-instrument schedule with holidays and allows external display. Either way, encode it with boundary tests before any exception is added.
2. Binance: confirm `data-api.binance.vision` answers from the deployment region (Binance blocks some locations); its terms for display of market data.
3. Apply migration `20261130000001_market_and_beta_admin.sql` (review first); insert admin row(s) in `mentor_beta_admins` by owner SQL; set `MENTOR_BETA_ADMIN_IDS`.
4. Set `MENTOR_MARKET_ENABLED=on` only after 1–3; keep `MENTOR_MARKET_KILL` ready.
5. One supervised real smoke per provider (one instrument, H1), compare price/time with the provider's own page, then UAT.
