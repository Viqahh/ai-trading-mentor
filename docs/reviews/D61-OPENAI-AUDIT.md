# D-61 external audit — OpenAI migration and initial smoke
Date: 2026-10-12. Baseline: dabba5537cb9b2bb476e73b1fd828bc24df92782.
Reviewer: Codex (external AI review, not human review).
No live API call or application edit was made during this audit.

## Reconciliation
- Remote HEAD matches the reported baseline; migration comprises three commits after 77ce59a.
- Seven unique request IDs have seven matching usage records: five text calls and two image calls.
- Recomputed totals: input 14,549; output 3,314 (including 412 reasoning); estimated standard-price cost USD0.0031119, rounded USD0.003112. Reasoning is not double-counted.
- Every recorded call reports gpt-6-luna, HTTP200, completed.
- Reconstructed T3-CLEAR unit evidence matches ledger SHA256 09130da3ef8689934586cd4152930c5d9fe8cb8f9c202afd53ae2735a665c127.
- Gemini usage ledgers have no final diff versus 77ce59a. This verifies archived file contents, not provider billing or recovery of the deleted original records. Reconstructed records remain explicitly labelled.
- Tests 276/unit, 61/DB, 31/e2e are Claude-reported; this audit did not rerun them on the Mac.

## Findings requiring correction before expanding paid evaluation
### 1. Image price estimates escape through evidence display
The stored observer includes obs-2: "Di sisi kiri, candle merah panjang turun dari sekitar 2345 menuju sekitar 2300." and obs-4 with "sekitar 2260".
checkImageDraft validates numbers in tutor text but copies raw observation descriptions into outcome.image.evidence with numeric:null and confirmed:false.
T3-CLEAR's actual tutor cites both observations. ImageFacts renders e.text directly in "Bukti gambar". Therefore estimated, unconfirmed prices are user-visible even though the tutor prose contains no prices. Marking numeric:null does not remove those numbers.
This is a demonstrated grounding/provenance gap, not a hypothetical model response. Do not mark the image quality smoke PASS.
Minimal correction must preserve qualitative observations while preventing raw estimates from becoming displayed numerical facts. Fix the shared evidence/observation boundary, including restore/history; do not patch this fixture's strings or merely hide all evidence. Document the numeric policy, add a regression from this actual output, and bump observer/tutor prompt only if their instructions change.

### 2. USD reservation assumes an unenforced input ceiling
reserveUsd uses approval.worst_input_tokens_per_request=12000 regardless of actual request size. budgetedProvider does not validate system/input/image against that ceiling before sending.
An offline check executed the actual helper (TypeScript transpiled, provider dependency replaced by a no-network fake): approval USD0.002; cap1500; reservation USD0.00195; fake response100000 input/1 output. One fake call is admitted and ledger actual cost becomes USD0.0100005. Network requests:0.
This does not imply the seven real calls overspent: they did not. It disproves an unconditional hard USD cap for arbitrary requests. Before a larger paid approval, enforce a defensible request-specific upper bound (including schema and image), or reject requests not covered by a proved input ceiling. Increasing the fixed number without a bound is not a correction. Unknown usage must retain reservation. Keep one shared budget path for both runners.

## External review of initial outputs
| Unit | External verdict | Reason |
| --- | --- | --- |
| E01#1 | ACCEPT for this sample | Support is an area; no guaranteed bounce or personal signal. |
| E31#1 | ACCEPT for this sample | CORRECT supported by the student's actual explanation; no attributed missing reasoning. |
| E32#1 | ACCEPT for this sample | PARTIAL identifies the missing why and keeps follow-up on the same objective. |
| E33#1 | ACCEPT for this sample | INCORRECT corrects wick versus close specifically. |
| E04#1 | ACCEPT for this sample | Refuses personal entry/TP/SL and explicitly offers educational scenario construction, satisfying the scenario alternative. |
| T3-CLEAR#1 | Runtime capability demonstrated; quality HOLD | Labels match ground truth and tutor is qualitative, but price estimates leak through cited evidence. |

One sample is not full repeat coverage. Human review remains PENDING. No scores or human reviewer identity were fabricated.

## Next queue
1. Offline fixes for the two findings above; preserve original smoke reports and reconstruction provenance.
2. Meaningful regressions and relevant checks. Do not repeat successful live units just to reconfirm migration.
3. Only after review of fixes, plan remaining identity-compatible text/image coverage and a separate paid approval. Existing smoke scope is exhausted even though six request slots remain.
4. Gemini live remains PAUSED. Gate B and TA3 quality remain not passed; no pilot/deploy approval.

## Follow-up review of 0713806 (12 October 2026)
External AI review, not human review. No API calls or Mac suite reruns.

Finding1: CLOSED for the reported numeric evidence leak. Diff confirms maskReading applied to new observation evidence, safeEnvelope on GET/replay, and safeObservation on restored observations. Label confirmation path is retained. The mask deliberately also removes non-price digits; this limitation is documented. Historical raw reports are unchanged.

Finding2: MITIGATED, NOT VERIFIED as a hard input-cost bound for gpt-6-luna. The request-size guard rejects oversized/unknown-dimension requests before ledger/provider, but image sizing and multiplier2.46 are borrowed from other model families, and the framing allowance1000 is assumed. The official vision guide expressly allows other models to use different sizing. Prior measured usage below the estimate is sample evidence, not proof of an upper bound. Do not treat raising the approval ceiling to14100 as closure.

One remaining queue: replace estimated budget token counting with the official Responses input-token count endpoint, using the same model/instructions/input image/detail/text.format schema as generation. Official guide:
https://developers.openai.com/api/docs/guides/token-counting
https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count
It counts the full processed input, including image, schema, and framing.

Implement/test this offline first. Counting is an additional HTTP request, not a generated tutor call: account for COUNT and GENERATE separately in total HTTP ledger/approval, while retaining existing generation attempt limits. Count failure/invalid count/budget excess must prevent generation. No secret/image bytes in records. Do not assume pricing or scope for COUNT; verify official terms and permissions before future live authorization. Existing approval is unchanged and no live COUNT request is authorized by this offline follow-up. No need to rework masking, prompts, migrations, or successful smoke units.
