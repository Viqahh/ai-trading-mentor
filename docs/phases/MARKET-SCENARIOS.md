# D-99 Market & Trading Scenarios (MVP) — 30 November 2026

Status: implemented locally with mock/fixture data. **Not live**: no real Twelve Data or Binance call has been made, no deploy, no Production change.

## 1. Data
- Watchlist (7, nothing else is scanned): XAU/USD, XAG/USD, EUR/USD, GBP/USD, USD/JPY (Twelve Data, aggregated quote), BTC/USDT, ETH/USDT (Binance Spot public market data). Timeframes M15, H1.
- One provider per instrument for candles **and** quote. Price types are separate: `LAST_TRADE` (Binance lastPrice; bid/ask/mid only when Binance sends both), `PROVIDER_LAST` (Twelve Data latest aggregated quote; no bid/ask, none invented).
- Snapshot contract (`src/mentor/market/data.ts`): instrument, provider/venue, currency, digits, timeframe, closed candles, last_closed_at, quote (price type, market time, market_open), fetched_at, status, reason, data issues, `mock`.
- Candle checks: order, duplicates, OHLC validity, alignment, future time, forming candle dropped, gaps. No gap is excused: no session schedule (weekend, daily break, holiday) is verified for any provider/instrument, so every missing candle is an unverified gap with its reason, and any data issue blocks the scenario and the active-asset ranking. **In practice (real payloads, §5b):** Twelve Data sends continuous H1 bars through the weekend, so no gap arises and nothing is excused; low-range candles are handled by the conservative low-range hold (§2). A real missing bar still blocks.
- Status: FRESH (last closed candle ≤1 interval + 2 min old AND a valid quote ≤60 s old), DELAYED (≤3 intervals, quote ≤30 min), STALE, CLOSED (provider says market closed), ERROR (no candles; quote missing, invalid, future-dated or not refreshed), UNSUPPORTED, LIMITED (provider cap or 429), DISABLED (flag/kill switch). Only FRESH is actionable.
- Cache: in-memory per instance + `mentor_market_cache` (public data only). Candles `provider:symbol:tf` until the next candle close + 20 s (min 60 s); quote `provider:symbol:Q` 60 s. A shared-row hit keeps its own `expires_at`. Concurrent requests share one fetch. Panels load on click; no client polling or cron; the card's expiry label follows the local clock.
- Limits: `mentor_market_take` (minute + UTC-day credits) and `mentor_market_block` (cool-down after 429/418, Retry-After, 60–3600 s). One HTTP per call, 8 s timeout, no retry. Separate from the USD5 OpenAI/Brave ceiling.

## 2. Rule set `mkt-rules-2` (`src/mentor/market/analysis.ts`)
Computed on closed candles only (≥60), one fixed rule, no optimisation, no win rate, no confidence.
1. Indicators: EMA20, EMA50 (SMA seed), ATR14 (Wilder).
2. Trend UP: EMA20 > EMA50, close > EMA50, EMA50 higher than 5 candles ago. DOWN mirrors. Else NEUTRAL → WAIT.
3. Swings: fractal pivot, 2 candles each side. Anchor = latest swing low below close (BUY) / swing high above close (SELL) within 30 candles. Target = latest opposite swing within 60 candles.
4. Setup: |close − anchor| ≤ 1.5 × ATR14. Entry = last closed close. SL = anchor ∓ 0.5 × ATR14. TP = target swing.
5. Rounding to instrument digits: entry nearest; BUY SL/TP down, SELL SL/TP up (conservative). Geometry BUY SL < entry < TP, SELL TP < entry < SL; RR from rounded levels; RR < 1.5 → WAIT.
6. Validity: 4 candles of the timeframe after the last closed candle. Cancelled (→ WAIT with reason) when expired, data not FRESH, quote beyond SL/TP, or the FRESH quote > 0.5 × ATR14 from entry. Invalidation also lists: candle close beyond the anchor before entry.
7. Any missing piece (trend, anchor, distance, target, RR, data quality) → WAIT with the concrete reason.

- `mkt-rules-2` (30 Nov 2026, from real payloads): a closed candle whose range is under 5% of the window's median range is **low-range**. The 5% threshold is a conservative heuristic, not a verified session classification: the cause (closed market, thin trading, provider behaviour) is not established. Low-range candles stay in the series and in EMA20/50 and the Wilder ATR14; nothing is dropped or excluded. If any of the last 15 candles is low-range the scenario is held (WAIT, with the reason), because ATR14 may not reflect volatility. A swing on a low-range candle is never used as an anchor or target. The card states how many low-range candles the window holds. The threshold is not tuned for BUY/SELL output.
- **Detector limit:** the reference is the window's own median range. If half or more of the window is low-range (for example a long holiday), the median itself is low and the detector stops flagging them. The replayed gold window already held 44 of 120 low-range candles (37%). A longer closed period could cross 50% and go undetected. The upgrade path is a verified per-instrument session schedule (§6 1b).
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

## 5b. Local real-data smoke (30 Nov 2026, owner-approved budget: 6 Twelve Data + 2 Binance HTTP, all used, none extra)
Run with `market-real-local` in `.claude/launch.json` (`MENTOR_MARKET_LOCAL_REAL=1`, local Supabase, no OpenAI/Brave key). Sanitized payloads: `tests/fixtures/market/smoke-20261130.json`, replayed in `tests/unit/market-real-fixtures.test.ts`.

| Instrument | Plan access (Basic) | Quote | Candles H1 | Gaps | Freshness | Scenario |
|---|---|---|---|---|---|---|
| XAU/USD | yes | PROVIDER_LAST, `last_quote_at` = last minute, `is_market_open` true | 121 bars, open time UTC, forming bar dropped | none (weekend sent as bars; 44 low-range, cause not verified) | FRESH | rules run; held (WAIT) while a low-range candle is among the last 15 |
| XAG/USD | **no**: HTTP 404 "available starting with the Grow or Venture plan" | – | – | – | UNSUPPORTED (plan) | none |
| EUR/USD | yes | PROVIDER_LAST, no bid/ask | 121 bars | none (weekend bars with real ranges) | FRESH | rules run (WAIT at smoke time: RR 0.58) |
| BTC/USDT | public | LAST_TRADE + venue bid/ask, mid from both | 121 bars, qv per bar | none | FRESH | rules run (WAIT at smoke time: too far from support) |

**REPLAY (local only):** `MENTOR_MARKET_REPLAY=tests/fixtures/market/<file>.json` (launch config `market-replay-local`) plays the recorded responses through the real adapters, chat route and panels. It is only accepted for files in that folder, is ignored when `VERCEL_ENV` is set, switches the demo off, never touches the network, credits or the shared cache, and judges each instrument at its own recorded fetch time, so the original timestamps keep their meaning. Every card, row and chat chip is labelled REPLAY. Verified 30 Nov 2026 through the app: the chat, Market panel and Aset aktif show the same gold snapshot (`mkt_6a1841e1ef42d9f7`, `mkt-rules-2`, FRESH, WAIT, same reason). Instruments without a recording are UNSUPPORTED "tidak ada rekaman".

Bugs found and fixed: plan refusal was shown as a generic provider error (now UNSUPPORTED with the reason); near-flat gold weekend bars could set swings and an understated ATR14 under scenario levels (now held by `mkt-rules-2`); Market/Aset aktif panels overlapped the widget note on desktop (own grid row). The panel and the chat share one snapshot through the cache.

## 5c. Release scope and request budget (from the implementation)
- **Scope.** `MENTOR_MARKET_SCOPE` defaults to `XAU/USD:H1,EUR/USD:H1,BTC/USDT:H1`; unset or invalid values fall back to this default and never widen it, and `all` serves the whole watchlist. `getSnapshot` enforces the scope for the chat, the Market panel and Aset aktif. Anything outside it gets UNSUPPORTED "belum termasuk cakupan rilis" before any cache read or request. Aset aktif only asks the in-scope H1 instruments, and the panel only offers in-scope choices. REPLAY and DEMO keep working inside the scope; use `all` locally to replay the other recordings.
- **Cost per snapshot (instrument + timeframe).** Each snapshot is one candle call plus one quote call, both cached and de-duplicated, with no retries.
  - Twelve Data: 2 HTTP = 2 credits.
  - Binance: 2 HTTP = weight 4 (klines 2 + ticker/24hr 2), counted against Binance's own caps and not against Twelve Data credits.
- **How often each call can run.** The quote is cached for 60 s, so it runs at most once per minute. H1 candles are cached until the next H1 close + 20 s, so at most about 25 times a day. The panel, chat and Aset aktif share those caches, so opening them together costs nothing extra.

| Provider (scope) | Cold start | Steady worst case | Worst case per day, if viewed every minute | Plan / config cap |
|---|---|---|---|---|
| Twelve Data (XAU/USD, EUR/USD) | 4 credits | 2 credits/min + 2/hour | ≈ 2 930 credits | Basic 8/min, 800/day; config default 7/min, 700/day |
| Binance (BTC/USDT) | 2 HTTP / weight 4 | 1 HTTP (weight 2)/min + 1/hour | ≈ 1 465 HTTP / weight 2 930 | Binance 6 000 weight/min per IP; config default 600/min, 50 000/day |

- **Consequence.** With constant use, Twelve Data reaches the 700/day config cap. After that the data turns LIMITED until 00:00 UTC; nothing is retried. Inflight de-duplication is per server instance, so two instances that miss the cache at the same moment can each fetch once.
- **Target smoke for this scope.** 4 Twelve Data credits (XAU/USD and EUR/USD, candles + quote) and 2 Binance HTTP (BTC/USDT). Set the caps to exactly these numbers for the smoke.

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

## 7. Release runbook (executed for internal accounts: Twelve Data 30 Nov 2026, BTC/Binance 3 Dec 2026)
**Gate 0: data licence (blocking).** No evidence yet that the data may be shown to app users.
- Twelve Data: the configured key answered as the Basic plan (8 credits/min). Basic is individual, personal/internal use. Showing data to app users needs a business plan with external display (Venture or higher), per https://twelvedata.com/pricing-business.md. What is missing: the account's plan name and a link or screenshot of its licence terms. Until then the market flag stays off for users.
- Binance public market data: the display/redistribution terms for app users have not been reviewed. What is missing: the applicable Binance API / market-data terms, checked for showing data to app users.

**Gate 1 (ready).**
- Migration `20261130000001_market_and_beta_admin.sql` reviewed. It is additive: new tables with RLS and explicit revoke/grant. The only `delete` prunes a provider's own usage rows older than 3 days. Two admin definer RPCs run on `auth.uid()` for `authenticated` only. The cache-key check allows M15/H1/H4/D1/Q (PGlite test).
- `create table if not exists` would keep an older constraint if the table already existed. Check in preflight that the target has no `mentor_market_*` table.
- Triggers: Actions run only on `pull_request`, and Vercel git deployments are disabled (`vercel.json`). A branch push without a PR deploys nothing.
- Region: `sin1`. Binance reachability from there is unproven until the smoke.

**Sequence once Gate 0 is met** (budget approved by owner: at most 10 Twelve Data credits and 6 Binance HTTP / weight 12, no retry, polling, OpenAI or Brave):
1. Preflight, read-only: Production deployment id and alias, env names (no values), DB snapshot/backup point, no `mentor_market_*` tables, beta/production state rows.
2. Apply the reviewed migration to the target.
3. Set env for **deploy A (smoke)**:
   - `MENTOR_MARKET_ENABLED=on`, `MENTOR_MARKET_KILL=off`, `TWELVE_DATA_API_KEY`, `MENTOR_MARKET_SCOPE` empty (release scope).
   - `MENTOR_MARKET_TWELVE_MINUTE_CAP=5`, `MENTOR_MARKET_TWELVE_DAY_CAP=10`, `MENTOR_MARKET_BINANCE_MINUTE_CAP=12`, `MENTOR_MARKET_BINANCE_DAY_CAP=12`.
   - `MENTOR_MARKET_MOCK`, `MENTOR_MARKET_LOCAL_REAL` and `MENTOR_MARKET_REPLAY` absent (they are also ignored when `VERCEL_ENV` is set).
   - Admin env apart: `MENTOR_BETA_ADMIN_IDS` plus `mentor_beta_admins` rows by owner SQL.
   - Staged deploy without moving the alias.
4. Smoke through an owner session on deploy A:
   - Gold and EUR/USD 15 menit/1 jam/4 jam, within a minute each: 3 candles + 1 shared quote = 4 credits each.
   - BTC 15 menit/1 jam/4 jam/harian: 4 klines + 1 ticker = 5 HTTP / weight 10.
   - Gold/EUR harian must be refused with 0 requests.
   - Then the Market panel and Aset aktif from the cache.
   - Check price/time/type/source, forming bar dropped, freshness, and H4 alignment of Twelve Data from the real response. Bars off the 4-hour UTC grid mean Twelve Data H4 is removed from the scope.
   - Any failed combination is removed from `MENTOR_MARKET_SCOPE`. WAIT is a valid result.
5. Set normal caps, for example the plan's per-minute limit minus margin and a daily cap below the plan's daily limit. Note that the DB day counter already holds the smoke credits. Then make a staged **deploy B**: env changes need a new deployment.
6. Verify deploy B read-only, from cache where possible, inside the remaining smoke budget. Then move the canonical alias to B.
7. Rollback: move the alias back to the previous Production deployment. Setting `MENTOR_MARKET_KILL=on` or flag `off` takes effect only after a redeploy.

**Lessons from the 30 Nov 2026 run (apply next time):**
- Staged URLs pass Vercel deployment protection only through `vercel curl` or a browser signed in to Vercel. Production write routes (chat) refuse non-canonical origins, so smoke on staged uses the GET panel/Aset aktif. Chat is checked after the alias move, within the remaining budget.
- `vercel env rm` needs interactive approval. Change values with `vercel env update NAME production`, then make a **new** deployment. A deploy made before the update keeps the old values (deploy B was discarded for that reason).
- Each staged host needs a new sign-in.
- Result: canonical `dpl_9Q7fT3qktbvWSuXasmdW4pfnuYRn`; previous `dpl_6ALAeqesDtoQsBTCSE93y9n3EhxL` is the rollback target.
- BTC done 3 Dec 2026: Binance Terms of Use read from the official iframe PDF (bin.bnbstatic.com) because binance.com fails TLS on the agent machine; clause 27 = non-commercial personal or internal business use. Smoke 5 HTTP + 1 canonical check = 6 HTTP / weight 12; normal caps 600/50 000. External display needs separate Binance permission; the separate API terms and prohibited-countries list were not reviewed.
