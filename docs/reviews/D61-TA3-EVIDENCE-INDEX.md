# TA3 image evidence index (D-61, OpenAI)
Per identity; evidence of one identity is never counted for another. DONE = coverage, not PASS. Raw reports in `evals/reviews/ta3/` (+ `-review.md`), unit files in `evals/reviews/ta3/units/`, ledger `evals/openai-usage.jsonl`.

| Identity (observer · tutor) | Run(s) | Units | Result |
| --- | --- | --- | --- |
| Luna ta3-o1 · Luna ta3-p3 | `ta3-2026-10-12T10-05-33-861Z` … `ta3-2026-10-12T10-13-36-591Z` (6 processes) | 24 | 23 DONE, T3-CROPPED#1 INCOMPLETE; observer wrote undrawn "2260" in 13/24 — superseded |
| Luna ta3-o2 · Luna ta3-p4 | `ta3-2026-10-12T10-39-43-395Z` | T3-CLEAR#1 | DONE, FAIL on undrawn "2260"; 23 NOT_RUN |
| Sol ta3-o2 (observer-only diagnostic, not TA3 units) | `evals/reviews/observer-sol/observer-sol-2026-10-12T11-11-03-336Z-live.json` | 6 OBS units | 6/6 registered criteria PASS |
| **Sol ta3-o2 · Luna ta3-p4 (current)** | `ta3-2026-10-12T12-09-22-124Z` | T3-CLEAR#1 | DONE, AI ACCEPT |
| **Sol ta3-o2 · Luna ta3-p4 (current)** | `ta3-2026-10-12T12-10-02-960Z` | T3-CROPPED#1 | DONE, **FAIL** required must (missing axes not acknowledged) → stop; 22 NOT_RUN |

Older: Gemini smokes 11 Oct (`ta3-2026-10-11T…`) are archive (HTTP 400); the 12 Oct Luna smoke `ta3-2026-10-12T06-57-32-183Z` predates evidence masking and is not reused. AI review: `D61-TA3-IMAGE-AI-REVIEW.md`. Human sheet: `D61-TA3-HUMAN-REVIEW-SHEET.md`.
