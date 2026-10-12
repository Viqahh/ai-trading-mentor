# D-61 — Codex follow-up on TA3 qualification (baa71c29)

12 October 2026. External AI review, not human acceptance. Reviewed remote baa71c29fde1d116d99ab9369f8d749d69129879 and its changes from d1ae99b. No live API, application change, approval amendment or Mac test run by Codex.

## Decision

Accept the narrow offline implementation for the intended scope; do not accept image quality. The qualification stop was correct and saved the remaining 23 units. Do not run them on unchanged Luna/auto/ta3-o2, and do not bump the prompt again as the next action.

Current: text ta2-p6 unchanged; observer ta3-o2; image tutor ta3-p4. Human gates remain PENDING, image feature flag false, Gemini PAUSED.

## What is verified

- generate() preserves sanitized/bounded semantic validation_errors on INVALID primary, repair and fallback calls. The existing trace/service retains whole call records; the TA3 runner/review sheet now preserves the field. Public image failure stays generic.
- The image prompt correction explicitly makes UNKNOWN override the original claim, qualifies the old “timeframe yang kamu pilih” example, and confines a question to follow_up. The E22/E24 stage expectations were changed openly rather than silently declaring the historical mismatch a pass.
- compile.ts changes are confined to image constants/building; the report states all 14 captured text prompts are byte-identical. Claude reports unit311, DB63, e2e31, lint/typecheck/build PASS. Those runs were not repeated by Codex.
- Qualification raw result is mechanically DONE but fails the label-grounding criterion. Observer includes 2260 as PRICE_AXIS lbl-9, with a region overlapping the price-tag area. It is not visibly drawn text. Tutor is VALID, qualitative, Indonesian and snapshot-specific, with no repair.
- Ledger reconciles 236 HTTP =115 COUNT +121 GENERATE. Measured generation USD0.0548532; committed USD0.1928532 including COUNT allowance. Remaining164 HTTP under the amended400/USD1 main approval.

## Correct the diagnosis wording

The renderer retaining a grid line while hiding its label is a plausible trigger. It does not prove how the model generated its false reading. The observed cause at the contract boundary is that the observer inferred a value and represented it as a transcribed label despite the no-inference rule.

Keep clear.png and its ground truth unchanged. An occluded label is a valid challenge resembling real charts; removing that challenge to obtain a pass would avoid the product failure. Do not blacklist2260 or introduce a fixture-specific production filter. The old false reading stays in historical evidence.

The displayed region does not certify OCR correctness either. Requiring a non-null box alone would not fix this result: the model already supplied a box.

## One next experiment — vary model only

Candidate: gpt-6-sol, observer only, same ta3-o2 prompt, schema, unmodified fixture bytes, detail:auto, reasoning:low, cap1500, store:false and observer timeout25s. Preserve all other payload fields. Existing Luna qualification is the control; do not pay for another identical Luna run.

Official model documentation confirms Sol accepts images and structured outputs at Standard USD2 input/USD10 output per million tokens. It does not establish that Sol will solve this chart OCR failure. Treat it as an empirical candidate, not a guaranteed fix. Current vision sizing documentation does not explicitly establish the Luna/Sol auto-vs-original behavior; do not assert that changing detail guarantees more resolution.

Proposed diagnostic:
1. CLEAR three independent observer-only repetitions.
2. If those three pass grounding, one each of blurred_labels, cropped_axis and injection.
3. Stop at the first provider failure, invalid observation, mismatch/unknown model, unexpected price label or failed fixture criterion. No repair, retry, fallback or tutor.
4. Maximum6 generations and6 COUNT =12 HTTP. Raw evidence, call/validation diagnostics and measured/reserved cost are retained. Ground truth is used only after the response, not in prompt/schema/repair.
5. A six-result diagnostic success is candidate evidence, not full TA3 acceptance; especially T3-CROPPED tutor remains unresolved.

Compare complete label precision/coverage, appropriate quality/uncertainty, Indonesian descriptions, exact original label text and injection handling. The clear price-axis/tag labels must match what is actually drawn, not just avoid the previously observed string. Blurred/cropped must not invent prices; injection must remain data. Unknown region is allowed if location cannot be determined.

## Cost/authorization proposal — not applied

Main approval only authorizes Luna; remaining request slots are not permission to spend on Sol. Preserve that approval.

Use the existing approval schema and shared append-only ledger via an isolated diagnostic approval/path. At checkpoint236 used, proposed diagnostic max_requests248 TOTAL, max_cost_usd0.45 TOTAL committed on the shared ledger, model Sol prices2/10, input ceiling12000, COUNT allowance0.0012 and six explicit diagnostic units. This does not replace or raise main400/USD1 approval.

Worst diagnostic reservation with observer cap1500:
6 × ((12000×2 +1500×10)/1000000 +0.0012) = USD0.2412.
Existing committed0.1928532 +0.2412 =0.4340532, below diagnostic total0.45 and existing globalUSD1. COUNT allowance remains a reservation, not a verified tariff. Refuse if current ledger has advanced so the approved totals are insufficient.

This is a proposed owner-scoped experiment only. No request or approval was made by this review. See the separate observer experiment handoff for a single copyable scope. Do not wire Sol into the app/production observer or launch the full suite until results and model-role cost/config identity are decided.

## Sources and evidence

- Raw qualification: evals/reviews/ta3/ta3-2026-10-12T10-39-43-395Z-live.json.
- [Official GPT-6 Sol model](https://developers.openai.com/api/docs/models/gpt-6-sol) — modality, structured outputs, reasoning and Standard prices, checked12Oct2026.
- [Official vision guide](https://developers.openai.com/api/docs/guides/images-vision) — detail behavior is model-specific; original recommendation is conditional on support, not proof for this Luna request.
