# Status and handoff
Updated: 5 Oktober 2026 · TA1 + D-27/D-28 + Gate B prep (D-29/D-30) · **Gate A belum lulus** (Docker) · **Gate B belum lulus** — live run #1 INCOMPLETE (0/43 teramati), human review PENDING

## Phase / scope
TA1 — text mentor + Custom Rules + reliable history (docs/phases/TA1.md). TA2 belum dimulai.

## Repository, branch, commits
- Repo private: https://github.com/Viqahh/ai-trading-mentor (dibuat 5 Okt 2026).
- Branch `feat/ta1-text-mentor` sudah di-push tanpa force. Branch ini juga default branch karena satu-satunya branch.
- Commits: `5613f7e` implementasi → `af5dc6e` status → `e810af3` review + eval runner → `a581eee` D-27 → `b629747` D-28 → `7b4ce8d` D-29 → commit D-30 live run #1 (lihat `git log -1`).
- Tidak ada merge/deploy. `TA1-review.zip` lama tetap lokal dan gitignored.
- Yang ter-track hanya `.env.example`; `.env*`, `node_modules`, `.next` dan `evals/runs` di-ignore.

## Checks (5 Okt 2026, setelah D-30)
| Command | Hasil |
| --- | --- |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 6 files, 70 tests (termasuk PGlite, polling, runner Gate B: approval free, biaya 0, coverage, pacing) |
| `npm run eval:ta1` (dry-run) | PASS — 11 kasus, 38 run terencana, batas 86 call, 0 network call; laporan + lembar review dibuat |
| `npm run eval:ta1:preflight` (EVAL_MAX_CALLS=86) | READY |
| `npm run build` | tidak diulang — kode aplikasi tidak berubah sejak PASS di `b629747` |
| `npm run test:db` | **NOT_RUN** — Docker Desktop tidak berjalan (`docker info` exit 1) |
| `npm run test:e2e` | **NOT_RUN** — butuh Supabase lokal |
| Eval live E01–E11 (Gate B) | **INCOMPLETE** — run #1 `ta1-2026-10-05T07-59-05-943Z-live`: 38 call, 0/43 tahap teramati (503 high demand, 429 free tier 5 RPM) |

## Perbaikan D-27 dan buktinya
| Perbaikan | Bukti dijalankan | Belum dijalankan |
| --- | --- | --- |
| Guide follow_up non-null wajib tepat satu pertanyaan | unit (pernyataan tanpa "?" dan dua pertanyaan ditolak) | — |
| Klarifikasi mempertahankan mode Guide/Practice/Check; balasan tidak dinilai (kecuali Check = reasoning); klarifikasi tidak disuspend; prompt memakai mode efektif | unit | tests/db (test double), e2e |
| Refresh PENDING terbatas (2 s × 30), berhenti saat terminal/unmount | unit `shouldPoll` | e2e (Cancel → hasil muncul tanpa reload) |
| Retry dengan versi prompt/knowledge/schema berbeda ditolak sebelum provider | PGlite (3 variasi versi; versi sama tetap bisa retry) | tests/db (0 provider call) |
| D-28: polling lanjut saat fetch gagal dalam batas 30; give-up tampil dengan tombol Muat ulang status; stop saat unmount (termasuk load in-flight) | unit flow test `startPolling` (fake timers: 2 gagal → lanjut → selesai; selalu gagal → 30 load + ERROR; LIMIT; stop) | e2e |
| D-28: `PROMPT_VERSION` = `ta1-p2`; turn gagal `ta1-p1` → VERSION_CHANGED, tetap FAILED, attempt_count 1, tanpa token baru | PGlite + assertion eval runner | tests/db (0 provider call dengan prompt_version ta1-p1) |

## Evidence by type
- **Mock/PGlite (dijalankan):**
  - state, klarifikasi, validasi;
  - fallback/timeout/retry SDK;
  - SQL RPC (grants, satu turn aktif, replay, mismatch, lease/token, retry eligibility/stale/versi, quota, revisions);
  - eval runner.
- **Static review saja:**
  - ownership per request dan isolasi service role;
  - JSON-only mutasi;
  - finish setelah exception pasca-claim;
  - wiring `startPolling` ke React effect (pendingKey/pollRun) dan render alert muat ulang.
- **Integrasi (ditulis, NOT_RUN):**
  - tests/db dan e2e. UI belum pernah dirender di browser.

## Gate B (D-29, D-30)
- Prasyarat live terpenuhi 5 Okt 2026: key ada di `.env.local` (nilai tidak dibaca/ditampilkan), `evals/gate-b-approval.json` dari owner (free tier, biaya/harga 0, max 86 call, input sintetis, data terms free tier diterima), `EVAL_MAX_CALLS=86`, fallback mati. Preflight ready.
- **Live run #1 `ta1-2026-10-05T07-59-05-943Z-live`** (sekali, tanpa rerun): primary `gemini-3.8-flash`, fallback disabled, prompt ta1-p2 / schema 1 / knowledge lessons-0.1-draft.
  - 38 call terpakai (dari 86 disetujui), 0 token, biaya 0, latency per tahap p50 432 ms / p95 2866 ms.
  - **Coverage: 0/43 tahap provider teramati.** 6× HTTP 503 "currently experiencing high demand" (awal run), 32× HTTP 429 "limit: 5 requests per minute on Free Tier", 5 tahap kedua E07 SKIPPED. Semua dicatat PROVIDER_UNAVAILABLE; tidak ada retry tersembunyi (1 call per attempt).
  - Tidak ada output model → human review tidak bisa dilakukan untuk run ini; lembar review tetap PENDING.
  - Laporan ditulis oleh logika lama dengan `status: COMPLETE`; itu salah (artinya hanya "semua repeat dicoba"). Status yang benar: **INCOMPLETE**. Logika diperbaiki: provider error = gap coverage.
- Perbaikan runner (tanpa API): status/coverage jujur; pacing free tier 24 s antar tahap provider (5 RPM teramati, override `EVAL_RPM`); approval schema per tier (free menerima biaya/harga 0).
- **Belum selesai:** semua 43 tahap provider (E01–E08, E10, E11; E09 deterministik PASS). Run baru butuh keputusan owner soal budget call: approval saat ini "maksimal 86 call"; 38 sudah terpakai bila batas itu total, sedangkan run penuh butuh hingga 86. Demand 503 bisa berulang.
- Gate B **NOT_PASSED**: butuh run COMPLETE + human review.

## Versions
Primary `gemini-3.8-flash` (belum pernah dipanggil), fallback disabled. `@google/genai` 2.27.0. Prompt `ta1-p2`, schema 1, knowledge `lessons-0.1-draft` (20 draft). Migrations `20261004000001_mentor_ta1`, `20261005000001_retry_version_check`.

## Blockers
1. Docker Desktop tidak start → test:db/e2e → Gate A.
2. GEMINI_API_KEY + tier + budget tertulis + keputusan data terms → Gate B.
3. Reviewer materi → status approved.

## Resume setelah Docker pulih
```
git pull --ff-only origin feat/ta1-text-mentor
npm install
npm run db:start
npm run db:reset          # kedua migration + .env.local + dev users A/B
npm run test:db
npm run test:e2e
```
Gate B (terpisah dari Docker): owner menentukan budget call untuk run #2 (perbarui `evals/gate-b-approval.json` bila perlu) → `EVAL_MAX_CALLS=<n> npm run eval:ta1:preflight` → `EVAL_MODE=live EVAL_MAX_CALLS=<n> npx vitest run evals/ta1.eval.ts` (pacing 24 s, ±17 menit) → human review lembar `-review.md`.
Perbaiki kegagalan; ulangi lint/typecheck/test/build hanya bila kode berubah; isi tabel Gate A di TA1.md §9; update STATUS; commit dan push branch yang sama (tanpa force). Gate A lulus hanya jika test:db dan test:e2e PASS. Jangan mulai TA2.
