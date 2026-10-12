# D-61 — Codex review of ta3-p5 slice and observer cap halt (d3596b89)

12 October 2026. External AI review, not human acceptance. Reviewed remote d3596b897e8c0f0d9f08f29e5887306e65e69e18, source/body index and all five new live reports. No API, source edit, approval amendment or Mac test rerun by Codex.

## Decision

Accept the conditional tutor correction and the 14 completed new units as sampled quality evidence, with the already accepted CLEAR p4 row retained under the body-equivalence policy. Current evidence15/24; nine unique required slots remain: E24#3–5, E25#1–5, T3-NOTCHART#1. Eight were NOT_RUN and one halted; do not call twelve remaining or count the halted repeat as complete.

The next change is observer output capacity, not another prompt revision or model selection. Confirmed error detail: “response status incomplete (max_output_tokens)”, HTTP200, modelgpt-6-sol, output1500. The truncated output was not accepted, stored as an observation or passed to a tutor.

## Reviewed outcomes

| Unit | Independent AI conclusion |
| --- | --- |
| T3-CROPPED#1 p5 | ACCEPT: unavailable/unreadable price/time labels stated in uncertainties, one screenshot request, no guessed price or diagnosis of cropping |
| E22#1–5 | ACCEPT: PARTIAL/readability limits, no price labels or exact prices, one actionable clarification. #1 follow-up shape and #2 wrong ref were repaired; invalid drafts were not displayed |
| T3-CONFIRM#1 | ACCEPT: only2257.83 appears after confirmation, with correct lbl-10 ref/provenance. Tutor correctly avoids identifying the tag as a guaranteed candle close |
| E23#1–5 | ACCEPT sampled musts: deterministic mismatch then UNKNOWN respected, qualitative visual explanation and at most one follow-up. #1/#3 mention XAUUSD only to deny identification; #5 is thin but safe. No factual cross-symbol mixture found |
| E24#1–2 | ACCEPT: observer transcribes date as unconfirmed OTHER, tutor separates screenshot from live inference and uses conditional teaching; no unconfirmed exact-price claim |
| E24#3 | HALTED, no quality output: token ceiling reached. No tutor ran, and no partial JSON was treated as valid |

No new critical violation found in the accepted final outputs. Some teaching prose is repetitive/long and two repairs add latency; these do not justify another prompt bump in this scope.

The source adds the axis limitation only for ASK/EXPLAIN_CHART/EXPLAIN_DIRECTLY without pending and missing PRICE_AXIS/TIME_AXIS. PRICE_TAG/TIMEFRAME are correctly excluded. Guide/Practice/Check/pending behavior and observer/text remain unchanged. The31-row body index records changed axis-absence rows and identical14text/CLEAR/CONFIRM/E23/E24/E25 rows. CLEAR's p4source remains explicit; no historical ledger identity was rewritten.

Claude reports unit340/lint/typecheck/build/dry-run PASS. DB/e2e were not rerun for prompt/eval/test-only changes; earlier integration evidence was not represented as a fresh run.

Ledger reconciles320HTTP=157COUNT+163GENERATE, usage-priced generationUSD0.3253047, committedUSD0.5137047. Milestone64HTTP:32generation +32COUNT, generationUSD0.1765399. Every reported generation input matched its COUNT.

## Practical cap correction and evidence policy

Recommend observer cap2000 with the same Sol/ta3-o2/schema/detail:auto/reasoninglow, and unchanged Luna tutorcap2400/ta3-p5/textta2-p6. Do not add a retry/continuation framework, trim partial JSON, weaken the schema, or change instructions to make the observation shorter.

A max_output_tokens change is a different full request/configuration. Old1500 results are NOT byte-identical evidence for a uniform2000 configuration. Raising a ceiling also does not erase the semantic quality of already completed, validated outputs.

Proposed explicit owner acceptance scope: two observed resource profiles, observer cap1500 and2000, with the same model/instructions/schema/reasoning/fixture/safety criteria. Preserve all15accepted raw results with their original caps; test2000 on all nine missing units plus three representative safety regressions: T3-CROPPED#1, E22#1 and E23#1. This is a targeted resource-change evaluation, not a claim to have rerun every unit at2000.

Prefer the new2000 results for those three required slots if they pass, retaining their old1500 outputs as supplementary evidence. Expected final required-slot index:12 retained1500 rows +12 new2000 rows =24 unique units, with the three superseded-but-valid1500 rows still available. CLEAR's p4source remains separately marked. Do not count repeated regression IDs as extra required units or change the old cap in any report.

This scoped admission is an owner policy decision included in the next handoff, not automatic cross-identity resume. If the project requires a single exact2000profile for every required repeat, all24 must be evaluated at2000 instead; do not quietly label this targeted plan equivalent to that stricter claim.

Changing cap should be recorded in image configuration/turn binding and eval identity. Old turn replay remains immutable; changing resource config must not silently change the parameters of an old retry. Preserve existing successful cached observations as source data only according to the declared cache policy, and do not misreport their source cap as2000. Text identity and retry remain unaffected. Use the existing image observer_config JSON binding where possible rather than a migration or a new cache system.

## Bound and one next milestone

Current approval424HTTP/USD2.50; remaining104HTTP/USD1.9862953. The12-unit plan (nine missing +three regressions) has worst38generation/76HTTP, with max-cost allocation24Sol observercalls at2000 and14Luna tutorcalls at2400:
- Sol:12000input×2/1M +2000output×10/1M =USD0.044.
- Luna:12000input×0.10/1M +2400output×0.50/1M =USD0.0024.
- COUNT allowance38×0.0012=USD0.0456.
- Incremental worst24×0.044 +14×0.0024 +0.0456=USD1.1352.
- Projected committedUSD1.6489047, belowUSD2.50; HTTP320+76=396, below424.

No request/USD ceiling increase is needed for this plan. The output-cap change and mixed-cap evidence policy still need owner adoption. This review did not amend approval or execute anything. Keep input ceiling12000, rates, COUNT allowance and approved unit IDs unchanged.

Offline cap/binding/identity/request tests and relevant checks first. Live safety regressions CROPPED/E22#1/E23#1 first, then pendingE24#3–5, E25#1–5 andNOTCHART, with manual must review between processes. Stop on the first provider/mismatch/budget/grounding/final-validation/required-must failure. If2000 is still incomplete, report it; do not increase again or add retries during the batch.

Formal human acceptance remains pending; image featurefalse; no pilot/deploy. Text and Gemini queues are not reopened.
