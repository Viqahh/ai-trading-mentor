# D-61 — Codex review of observer Sol diagnostic (87290ab1)

12 October 2026. External AI review, not human acceptance. Remote 87290ab1bfc735f4895a5161673a3c9f4c704e49 verified. No API request, source edit, approval amendment or Mac test run by Codex.

## Decision

Accept gpt-6-sol as the candidate observer for the next integrated TA3 evaluation. Its six diagnostic results meet the registered sampled label criteria. Do not call them six passing TA3 units or an image gate PASS. No more observer prompt/detail experiments are requested before role integration.

Text ta2-p6 stays unchanged and its external acceptance is not reopened. Observer ta3-o2 and image tutor ta3-p4 stay unchanged. Use Sol for the image-reading role and Luna for tutor/text through explicit role config; keep defaults and image rollout flag unchanged until accepted.

## Independently checked evidence

Read the full six observation payloads, request hashes/config, score logic, diagnostic code, fixture geometry helper, ledger, main approval and role/prompt pipeline. CLEAR#1–3 each contain all seven visibly drawn price-axis/tag labels, no2260, with appropriate boxes under the registered tolerance. Injection contains the two original instruction lines as OTHER, not obeyed. BLUR contains no labels and acknowledges unreadability. CROPPED contains no price labels; it is scored CLEAR with no missing-axis uncertainty, which was allowed in this narrow diagnostic.

Time-axis labels were not part of the registered scorer, but the four clear/injection observations transcribe the expected visible time labels in the inspected outputs. This small result is not evidence of general OCR accuracy on diverse real-user charts.

COUNT equals generation input6/6; all responses report gpt-6-sol. Ledger reconciles248 HTTP=121COUNT+127GENERATE; measured generationUSD0.1252912, committedUSD0.2704912. Diagnostic generationUSD0.070438, COUNT reservationUSD0.0072, total committed incrementUSD0.077638.

Claude reports326unit/lint/typecheckPASS for eval-only changes. The real-ledger resume test was changed from an exact empty-reuse assertion to exclusion of the old pre-mask smoke ID. That no longer asserts the complete todo/reuse list; deterministic temp-ledger tests remain preferable for the actual identity/resume contract. This does not invalidate the six live OCR results.

## Two qualifications to the report

1. Candidate acceptance is about price-label grounding on the sampled fixtures. CROPPED's missing axes are not acknowledged; the integrated T3-CROPPED tutor requirement is still unverified. Put that unit immediately after CLEAR in the next pipeline evaluation, before spending on the other22.
2. The statement that the tutor only sees masked observation descriptions is incorrect for the inspected code. image-turn passes obs.payload to buildImagePrompt; buildImagePrompt copies x.description into image_observation_untrusted. Numeric masking protects displayed evidence/read paths and the tutor validator enforces output provenance, but numeric positional descriptions do reach the tutor as untrusted data. Correct this claim in docs; do not claim input masking that does not exist. There is no newly observed price leak to users from this diagnostic, because no tutor ran. Preserve safeguards and test them in the integrated evaluation; this review does not request an additional prompt change.

## Minimal role integration

Add observerModel resolved from MENTOR_OBSERVER_MODEL or primaryModel. Override primaryModel only for observer generate() and observerConfig/cache/claim binding. Tutor/text retain cfg.primaryModel.

Include observer identity in image eval/cache and existing image retry binding. Do not add the observer field to every text provider identity and invalidate text retries whose request/model never changed. Changing the observer model must refuse old-image retry before provider/extra quota; new image turns may use the new config.

Keep one OpenAI adapter/provider. Budget chooses explicit approved prices for the requested model; no unapproved model or price fallback. Legacy single-model approvals should remain valid if no observer override is used. Use the same shared ledger; costs already measured in old usage lines are not recomputed at new prices. Per-call model guards compare with the model requested for that role, not with the tutor model.

## Worst-case budget correction

Counting only24 observer primaries understates the shared repair policy. Each initial image attempt has at most3 generations and at most1repair: observer can use2 Sol calls, leaving1 tutor call. There are24 initial attempts plus6 observer-reusing attempts (5RESOLVE+1CONFIRM), each of which can use2 Luna calls.

Thus a conservative maximum-cost allocation within the84-call bound is48 Sol observer calls +36 Luna tutor calls. Other allocations with more Luna/less Sol are cheaper at these approved prices.

At the unchanged12000-token input ceiling:
- Sol observer cap1500: (12000×USD2 +1500×USD10)/1M=USD0.039 percall.
- Luna tutor cap2400: (12000×USD0.10 +2400×USD0.50)/1M=USD0.0024 percall.
- COUNT allowance84×USD0.0012=USD0.1008.
- Incremental worst reserve48×0.039 +36×0.0024 +0.1008=USD2.0592.
- Existing committed0.2704912 +2.0592=USD2.3296912.
- Required HTTP ceiling248used+2×84=416TOTAL.

Proposal: main approval416HTTP TOTAL and USD2.50TOTAL; keep12000input ceiling, existingCOUNT allowance, observercap1500/tutorcap2400, same24 reviewed image units, explicit pricesSol2/10 andLuna0.10/0.50. This is not USD2.50additional and not authorization to consume the fullUSD10deposit. Typical committed increment based on current samples may be aboutUSD0.35–0.42, but that is an estimate, not a reserve or guarantee.

This proposal is NOT an approval edit or live permission by Codex. Use the owner-adopted mixed-role handoff before live. Do not lower the input ceiling merely to make preflight green. If owner wants to retainUSD1total, only a smaller explicitly scoped slice fits the present worst-case policy; do not claim that approval covers the full24.

Preflight must use role call bounds and correct output caps. Multiplying every call by Sol/tutorcap2400 would over-reserve incorrectly; ignoring observer repairs would under-reserve. Request-level guards continue to enforce counted input and actual remaining budget.

## One next milestone

Offline role config/cache/retry/budget/preflight/report tests; all relevant engineering checks. Then one integrated qualification-gated run:
1. T3-CLEAR#1 under Sol observer/Luna tutor.
2. T3-CROPPED#1 immediately next, if CLEAR passes.
3. Remaining22units only if both pipeline criteria pass. Reuse those two DONE units under the exact same identity; do not run them again as extra smokes.
4. Stop on provider/mismatch/budget/grounding/final validation/required-criterion failure. Save actual diagnostics; no automatic rerun, model or prompt change.
5. Per-unit external review, human acceptance separately recorded; image featurefalse, no pilot/deploy.

Observer-only diagnostics are not a substitute for these image-unit stages. Existing Luna/old-image unit results remain immutable but are not reused as mixed-role quality evidence.

Sources: raw evals/reviews/observer-sol/observer-sol-2026-10-12T11-11-03-336Z-live.json; docs/reviews/D61-TA3-OBSERVER-SOL-AI-REVIEW.md; current config/image-turn/compile/ta3/budget code; official model prices previously checked12Oct2026 at https://developers.openai.com/api/docs/models/gpt-6-sol and https://developers.openai.com/api/docs/models/gpt-6-luna.
