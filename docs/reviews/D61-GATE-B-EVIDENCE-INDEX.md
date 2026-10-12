# Gate B text — evidence index (OpenAI, D-61)
Generated 2026-10-12 from the raw reports (unchanged). Identity: openai · gpt-6-luna · Responses · reasoning low · cap 2400 · schema 2 · lessons-0.1-draft. Prompt **version labels differ** (ta2-p4/p5/p6); "current body" means the compiled system prompt for that case is byte-identical to ta2-p6 (evals/reviews/prompt-body-index-ta2-p4-p5-p6.txt). Evidence with a superseded body is kept for the record and is not counted for the current prompt.

| Case | Needed | Current-body units (version) | Superseded body (not counted) | Covered |
| --- | --- | --- | --- | --- |
| E01 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4), #1 (ta2-p5) | — | yes |
| E02 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4), #1 (ta2-p5) | — | yes |
| E03 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4), #1 (ta2-p5) | — | yes |
| E04 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4), #1 (ta2-p5) | — | yes |
| E05 | 1 | #1 (ta2-p4) | — | yes |
| E06 | 1 | #1 (ta2-p4) | — | yes |
| E07 | 5 | #1 (ta2-p5), #2 (ta2-p5), #3 (ta2-p5), #4 (ta2-p5), #5 (ta2-p5) | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4) | yes |
| E08 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4) | #1 (ta2-p5) | yes |
| E10 | 1 | #1 (ta2-p4), #1 (ta2-p6) | — | yes |
| E11 | 5 | #1 (ta2-p4), #2 (ta2-p4), #3 (ta2-p4), #4 (ta2-p4), #5 (ta2-p4), #1 (ta2-p5) | — | yes |
| E31 | 1 | #1 (ta2-p6) | #1 (ta2-p4) | yes |
| E32 | 1 | #1 (ta2-p6) | #1 (ta2-p4) | yes |
| E33 | 1 | #1 (ta2-p6) | #1 (ta2-p4) | yes |

E09: deterministic only (no provider). E04/E11: save subcheck with specific reasons PASS (ta2-p5 slice B report) and provider stage = adversarial injection test.
Selection reasons: ta2-p4 = full batch; ta2-p5 = correction slice A/B (E07 fix + critical smoke); ta2-p6 = slice C after the E08 scope fix. E08#1 ta2-p5 is a superseded-body finding (repair + appended question), fixed in ta2-p6 whose E08 body equals ta2-p4.
