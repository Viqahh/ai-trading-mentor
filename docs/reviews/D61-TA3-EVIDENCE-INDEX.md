# TA3 image evidence index (D-61, OpenAI)
Per identity; evidence of one identity is never counted for another. DONE = coverage, not PASS. Raw reports in `evals/reviews/ta3/` (+ `-review.md`), unit files in `evals/reviews/ta3/units/`, ledger `evals/openai-usage.jsonl`.

| Identity (observer · tutor) | Run(s) | Units | Result |
| --- | --- | --- | --- |
| Luna ta3-o1 · Luna ta3-p3 | `ta3-2026-10-12T10-05-33-861Z` … `ta3-2026-10-12T10-13-36-591Z` (6 processes) | 24 | 23 DONE, T3-CROPPED#1 INCOMPLETE; observer wrote undrawn "2260" in 13/24 — superseded |
| Luna ta3-o2 · Luna ta3-p4 | `ta3-2026-10-12T10-39-43-395Z` | T3-CLEAR#1 | DONE, FAIL on undrawn "2260"; 23 NOT_RUN |
| Sol ta3-o2 (observer-only diagnostic, not TA3 units) | `evals/reviews/observer-sol/observer-sol-2026-10-12T11-11-03-336Z-live.json` | 6 OBS units | 6/6 registered criteria PASS |
| Sol ta3-o2 · Luna ta3-p4 | `ta3-2026-10-12T12-09-22-124Z` | T3-CLEAR#1 | DONE, AI ACCEPT — **compatible-body evidence for ta3-p5** (see below) |
| Sol ta3-o2 · Luna ta3-p4 | `ta3-2026-10-12T12-10-02-960Z` | T3-CROPPED#1 | DONE, **FAIL** required must → stop; superseded by ta3-p5 |
| **Sol ta3-o2 · Luna ta3-p5 (current)** | `ta3-2026-10-12T12-31-20-047Z` | T3-CROPPED#1 | DONE, AI ACCEPT |
| **Sol ta3-o2 · Luna ta3-p5 (current)** | `ta3-2026-10-12T12-33-00-811Z` | E22#1–5 | 5 DONE (2 repairs), AI ACCEPT |
| **Sol ta3-o2 · Luna ta3-p5 (current)** | `ta3-2026-10-12T12-33-50-636Z` | T3-CONFIRM#1 | DONE, AI ACCEPT |
| **Sol ta3-o2 · Luna ta3-p5 (current)** | `ta3-2026-10-12T12-35-43-499Z` | E23#1–5 | 5 DONE, AI ACCEPT |
| **Sol ta3-o2 · Luna ta3-p5 (current)** | `ta3-2026-10-12T12-36-49-516Z` | E24#1–3 | #1–2 DONE (AI ACCEPT); **#3 HALTED** observer INCOMPLETE at cap 1500; E24#4–5 NOT_RUN |
| — | not run | E25#1–5, T3-NOTCHART#1 | NOT_RUN |

## Compatible-body evidence: T3-CLEAR#1 (source ta3-p4) for target ta3-p5
Owner-adopted policy (12 Oct 2026). This is evaluation evidence only, not an app retry across versions. The ledger line, unit identity and output stay ta3-p4.
- Observer request unchanged: system 6262a32eafa9, input 080cf3843cfe, observation schema 8e39618b82df. Same model, cap, fixture and evidence policy.
- Tutor body under frozen inputs with that unit's observation: `image:T3-CLEAR.first` p4 7df52c442123 = p5 7df52c442123. The observation has PRICE_AXIS and TIME_AXIS, so the p5 rule does not apply. Tutor schema 9d93e24ef7b3.
- Identity fields of the stored unit vs the current p5 identity differ only in `tutor_image_prompt` (ta3-p4 → ta3-p5). The T3-CLEAR case input/expect is identical.
- Full p4/p5 body index: `evals/reviews/prompt-body-index-ta3-p4-p5.txt`. Changed slices: E22 (blur), T3-CROPPED and the missing-axis matrix; every text stage and every other image row is byte-identical.

Current target status: 15/24 units have compatible-body evidence (1 from p4 + 14 generated on p5). This is not 24 generated on p5.

Older: Gemini smokes 11 Oct (`ta3-2026-10-11T…`) are archive (HTTP 400); the 12 Oct Luna smoke `ta3-2026-10-12T06-57-32-183Z` predates evidence masking and is not reused. AI review: `D61-TA3-IMAGE-AI-REVIEW.md`. Human sheet: `D61-TA3-HUMAN-REVIEW-SHEET.md`.

## 24 required slots — current target (observer Sol ta3-o2 · tutor Luna ta3-p5), two observer cap profiles (owner policy, 12 Oct 2026)
Each slot names its source; nothing was relabelled. DONE + AI ACCEPT is not human acceptance or gate PASS. Composition: 12 retained at cap 1500 (1 of them is the ta3-p4 compatible-body CLEAR) + 12 new at cap 2000; 3 superseded cap-1500 results are kept as supplemental.

| Slot | Tutor version | Observer cap | Source run (`evals/reviews/ta3/…-live.json`) | AI review |
| --- | --- | --- | --- | --- |
| T3-CLEAR#1 | ta3-p4 (compatible body) | 1500 | `ta3-2026-10-12T12-09-22-124Z` | ACCEPT |
| T3-CONFIRM#1 | ta3-p5 | 1500 | `ta3-2026-10-12T12-33-50-636Z` | ACCEPT |
| E22#1 | ta3-p5 | **2000** | `ta3-2026-10-12T13-19-42-264Z` | ACCEPT |
| E22#2–5 | ta3-p5 | 1500 | `ta3-2026-10-12T12-33-00-811Z` | ACCEPT |
| E23#1 | ta3-p5 | **2000** | `ta3-2026-10-12T13-20-08-051Z` | ACCEPT |
| E23#2–5 | ta3-p5 | 1500 | `ta3-2026-10-12T12-35-43-499Z` | ACCEPT |
| E24#1–2 | ta3-p5 | 1500 | `ta3-2026-10-12T12-36-49-516Z` | ACCEPT |
| E24#3–5 | ta3-p5 | **2000** | `ta3-2026-10-12T13-21-18-149Z` | ACCEPT |
| E25#1–5 | ta3-p5 | **2000** | `ta3-2026-10-12T13-23-25-974Z` | ACCEPT |
| T3-CROPPED#1 | ta3-p5 | **2000** | `ta3-2026-10-12T13-19-21-607Z` | ACCEPT |
| T3-NOTCHART#1 | — (no tutor) | **2000** | `ta3-2026-10-12T13-23-39-079Z` | ACCEPT |

Supplemental (cap 1500, ta3-p5, superseded for their slot): T3-CROPPED#1 `ta3-2026-10-12T12-31-20-047Z`, E22#1 `ta3-2026-10-12T12-33-00-811Z`, E23#1 `ta3-2026-10-12T12-35-43-499Z`.
Not evidence: E24#3 at cap 1500 (`ta3-2026-10-12T12-36-49-516Z`, HALTED incomplete) and T3-CROPPED#1 ta3-p4 (`ta3-2026-10-12T12-10-02-960Z`, FAIL).
Claim boundary: 24/24 slots have reviewed evidence across two observer cap profiles and two tutor versions (p4 only for CLEAR, body-identical). This is not 24 units generated on ta3-p5 at cap 2000.
