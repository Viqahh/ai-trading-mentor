# Production owner readiness — reconciliation, 22 October 2026

Scope: reconcile existing evidence and SELECT-only Production checks. No new model calls, scope toggles, budget changes, Auth/env changes, deployment or merge.

## Decision

The deployed owner smoke environment works; **do not mark the full Production-owner release accepted or open signup yet**. The latest beginner text Guide scenario is verified. Current image preflight is blocked by the remaining smoke USD allowance, and a hosted kill-switch drill has no recorded evidence. These are specific unfinished gates, not reasons to repeat accepted UI/Guide tests.

## Exact release and protections

- Canonical https://ai-trading-mentor-production.vercel.app resolves via Vercel connector to READY Production deployment `dpl_8hnZUmXkga67V5nCqPvTGoNEJ6EP`, project `prj_FlqVtjqellFMSOeptE6GAGa3OYgl`, metadata source `b0c7c5d02e82cc4a633cccb0a33d51d6d7566c04`.
- [Exact-source CI](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39806584967) completed SUCCESS; recorded suite: lint/typecheck, 572 unit, 100 DB, 17 mocked HTTP UI, upload3/3, E2E63/63, build/trace/audit. No redundant rerun for this documentation-only audit.
- Project SSO protection is enabled for all deployments. Auth signup closure and canonical redirect configuration are historical owner/setup evidence; Auth configuration could not be freshly read through the available SQL/project connectors. No new Auth verification claim.
- Production Supabase `mpimwcjehdbgzlpbwgbo`: 17 migrations recorded; 13 mentor tables have RLS enabled and deny browser SELECT. Both Production budget RPCs are SECURITY INVOKER, empty search_path, and deny anon/authenticated EXECUTE. A SELECT call to state with a non-owner UUID returns null.
- Retention cron active: mentor-expire-attachments at minute17 hourly, mentor-rate-cleanup at minute43 hourly. Configuration is verified; this audit did not force expiration/deletion.
- No PENDING turns at audit. No owner checkout or Preview data was modified.

## Coverage: keep versions separate

| Flow | Existing evidence reviewed | Conclusion |
| --- | --- | --- |
| Mobile panels | D83 CI native scrolling tests and screenshots; owner says checked | Accepted owner layout report. Device/iOS and keyboard specifics not reported. Desktop split preserved by implementation; no new desktop UAT claim. |
| Beginner text Guide | Five turns in conversation `9a5d8fef`, 22Oct03:19–03:21UTC, ta2-p10/schema3 | Definitions/example → same-step ungraded help → INCORRECT stays step1 → CORRECT advances step2. Completed without errors. No need repeat. PARTIAL, full completion and other levels remain outside this scenario. |
| Historical Explain | Turn `b258dc03`, 21Oct11:46UTC, ta2-p7, snapshot `f53ca6cc` | Successful historical pipeline evidence, not current-prompt acceptance. Stored candle comparisons agree with response: closes00–08 above reference2292.45439017,09–10 below,11 above,12–15 below; end lows decline. Response labels single-pool swap ratios historical/non-live, reference educational; no trade instruction. |
| Historical Guide/Check | Old Guide turns present; no CHECK_ANALYSIS turn found | Old Guide included continuity defects later fixed. Current Guide/Check chart semantics are not proven by text-only smoke or mocks. |
| Uploaded chart | Turn `ae1feff1`, 21Oct11:34UTC, ta3-p12, one observer + tutor generation | Completed, qualitative response matches stored observer descriptions; missing symbol/timeframe retained as unknown and requested clarification. This is a text-to-observer consistency review, not a fresh visual inspection of the source image or proof for ta3-p15/arbitrary images. |
| Confirm metadata / delete | No CONFIRM flow requests in Production ledger; sent attachment still present | No Production completion claim. Do not delete owner's attachment merely to obtain a test result. |
| Kill switch | tests/db/production-budget.test.ts checks DISABLED after disabling scope and after expiry; full DB CI green. Installed RPC checks enabled/expiry before INSERT | Offline/local DB behavior and installed SQL confirmed. No hosted off/on drill recorded; do not claim it ran. |

## Actual allowance: use server accounting

SELECT `mentor_production_state(owner)` reports enabled=true, consent21Oct11:27UTC, phase=smoke, activation21Oct11:22:37UTC, expiry4Nov11:22:37UTC. Total limits250HTTP/125generation/USD5; smoke80HTTP/USD1.

- Used68HTTP =34COUNT+34GENERATE; all68 have usage records. Actual generations33Luna+1Sol.
- CommittedUSD0.8521434 = COUNT conservative commitments0.816 + generation measured costs0.0361434. This is **not** a claim that OpenAI invoiced USD0.8521434.
- Smoke left12HTTP and USD0.1478566. Total left182HTTP/91generation/USD4.1478566, but smoke phase applies the tighter limits.
- Current approval and production-live.ts preflight require TEXT/CHART/CONFIRM4HTTP,2generation,USD0.0528 per turn worst case. IMAGE6HTTP,3generation,USD0.1624. Thus a fresh IMAGE is currently unavailable due to smoke USD; waiting for daily reset or opening another conversation does not replenish it.
- No arithmetic increase, automatic reset/phase promotion or renewal is performed by this review.

## Prioritized remaining work

1. Keep existing owner text/UI available within current guards. Do not request repeated beginner Guide or mobile tests.
2. Prepare the hosted kill-switch drill with no model call: authenticated access before/off/after, compare ledger unchanged, restore original enabled state. Run only with a verified authenticated owner session and a controlled brief interruption; no such drill is claimed here.
3. Before spending more smoke quota, settle a bounded validation allocation for the actual missing current-version chart/image paths. Current image worst-case cannot fit; no new spend is authorized by this audit. Do not silently spend the remaining text budget and then discover image has no room.
4. Review existing tests/evidence for chart Guide/Check, image metadata/retention/delete and hosted isolation; use a dedicated disposable attachment if deletion must be tested. Retain old prompt evidence as history, not current PASS.
5. Only after the missing gates are resolved, make an explicit owner-phase/release decision without resetting ledger or expiry. PR#2 remains draft; no public signup, invitations or SMTP work is included.

The cloud setup document and older phase checklist contain dated checkpoints. This report is the authoritative reconciliation for this audit; unchecked historical entries do not imply already completed setup must be redone.
