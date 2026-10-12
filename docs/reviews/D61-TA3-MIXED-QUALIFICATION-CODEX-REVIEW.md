# D-61 — Codex review of mixed-role qualification (bfd6ff0b)

12 October 2026. External AI review, not human acceptance. Reviewed remote bfd6ff0b6a7fcbf7118dc2fcfe815dc85f144e3d, source changes since73bf589, and both full qualification reports. No API request, application change, approval amendment or Mac test rerun by Codex.

## Decision

Accept the scoped mixed-role wiring and the sampled T3-CLEAR#1 result. T3-CROPPED#1 fails the explicit limitation/clarification requirement, although the output is mechanically valid and does not invent prices. Fix that teaching behavior narrowly; do not reopen model selection, observer prompt, text gate, lifecycle or image UI.

The proposed rule “no axis labels means axes are not visible” is too strong. The tutor sees an observer payload, not the image. Absence of a transcribed PRICE_AXIS/TIME_AXIS label does not prove the axis itself is absent; it may be blurred, occluded or omitted by the observer. Require an honest statement that axis labels/scales are not available/readable in the supplied observation, followed by one request for a clearer labeled image. Do not diagnose cropping without evidence.

## Verified code and sampled outputs

- observerModel resolves from MENTOR_OBSERVER_MODEL or primaryModel. Observer config/cache/claim binding and observer generate use it; tutor/text remain primaryModel. Existing RPC observer_config comparison handles image retry without migration; text providerIdentity was not extended with observer model.
- Approval models carry explicit rates; unknown models fail before COUNT. COUNT/GENERATE and measured costs use the requested model's approved prices; old ledger costs are not rewritten. Per-role model checks are correct for these runs.
- Role preflight reserves48Sol +36Luna for the full84-generation bound under current approved prices/caps. Code selects the more expensive extreme using output price×cap; that selection is correct for the present20× proportional Sol/Luna prices. If future pricing changes, choose extremes using complete per-call reserve, not output alone. No extra change requested for this scoped pair.
- Claude reports unit337, DB64, e2e31, lint/typecheck/build PASS and mutation checks. Codex inspected implementation/evidence, not Mac test execution.
- CLEAR: observer Sol has all seven visible price labels with appropriate kinds/boxes, no2260; tutor Luna stays qualitative, snapshot-specific, conditional and non-actionable. No new critical problem found in that sample.
- CROPPED: observer has symbol/timeframe/venue only, no price/time-axis labels, CLEAR and no axis uncertainty. Tutor gives reasonable qualitative trend teaching but does not explicitly disclose unavailable scale/time labels or ask for context. That fails the must; marking DONE as mechanical coverage and stopping22 units was correct.
- Counts reconcile:256HTTP=125COUNT+131GENERATE; generationUSD0.1487648; committedUSD0.2987648. This milestone used8HTTP, generationUSD0.0234736, COUNT allowanceUSD0.0048. COUNT matched input4/4.

Reports: evals/reviews/ta3/ta3-2026-10-12T12-09-22-124Z-live.json and ta3-2026-10-12T12-10-02-960Z-live.json.

## Minimal next correction

Add a conditional tutor instruction in buildImagePrompt only when the relevant observation has no PRICE_AXIS and/or TIME_AXIS labels. PRICE_TAG is not a price axis; TIMEFRAME is not a time axis. Distinguish which information is unavailable, keep qualitative teaching allowed and no guessed numbers, and request one clearer screenshot with the needed labels in follow_up.

Scope to the image-explanation/question path being corrected; do not override Guide/Practice/Check state behavior. Keep the existing price-provenance rules intact. Wording must describe the observer's data limitation, not infer that the chart is cropped or has no axis.

Tutor image version advances to ta3-p5 because behavior changes. Observer ta3-o2, text ta2-p6, model roles, schema, validation/evidence policy, fixtures, caps and pricing stay unchanged. Align T3-CROPPED must openly around acknowledging unavailable/unreadable axis labels and one actionable clarification; retain no guessed price. Do not relabel the historical failure PASS.

This branch should change the cropped/blurred tutor requests, while a fully labeled CLEAR request remains byte-identical. Capture p4/p5 compiled request bodies under the same frozen inputs to prove that; avoid adding whitespace to unaffected requests. If other branches change, identify and evaluate that slice before claiming compatibility.

## Keep version provenance; do not pay for unaffected CLEAR

The runner's strict same-identity resume remains intact. Do not mutate old unit identity/ledger or insert the old result as a new p5 DONE.

Proposed owner-approved evaluation evidence compatibility: if CLEAR observer request and tutor request bodies/schema/model/config/fixture/case expectations are identical, its accepted p4 mixed-role result can remain a separately labeled compatible-body evidence row. This is the same distinction already used for text evidence; it is not a claim that p4 ran as p5, and it does not permit production retries across a version bump.

Record hashes/proof and sourcep4 explicitly in the curated evidence index/human sheet. Then evaluate CROPPED and E22#1–5 first underp5, followed by the other17 unrun units if the changed slice passes. Overall target:24 compatible-body units =1acceptedp4CLEAR +23newp5 units, not24 generated onp5 or one literal-version identity. This policy requires the owner's adoption in the handoff; it is not automatic resume behavior.

If full-body equivalence cannot be established, include CLEAR in the new run. Avoid a new equivalence/resume framework or a normalization rule that hides actual prompt changes.

## Budget and one next queue

Approval currently416HTTP/USD2.50total;256 already used leaves160HTTP. The23-unit plan withoutCLEAR needs at most81 generations/162HTTP, so it is short by2HTTP at worst case. Proposed ceiling424HTTP TOTAL covers the full24-case fallback (256+168), with USD2.50TOTAL unchanged. Only418 would be needed if the23-unit compatible-body plan is used; extra room is a ceiling, not a spending target.

Worst23-role reserve46Sol+35Luna+81COUNT =USD1.9752 increment, projectedtotalUSD2.2739648. Full24 fallback incrementUSD2.0592, projectedtotalUSD2.3579648, also belowUSD2.50. Keep input ceiling12000 and all prices/output caps unchanged. ExactCOUNT/request-level guards still apply. This review did not amend approval or send API.

One next milestone: conditional tutor fix + tests/body-diff proof → owner-scoped preflight → CROPPED first → E22five → other17, unless CLEAR needs fresh qualification because its body changed. Review each unit between processes; runner only auto-stops structural/provider/grounding failures, not prose musts. Stop at any required criterion failure; preserve diagnostics and report one actual next issue, no speculative prompt/model changes.

Human acceptance remains pending; image featurefalse; no pilot/deploy. Gemini staysPAUSED and text is not reevaluated.
