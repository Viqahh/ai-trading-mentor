# Status and handoff
Updated: 5 Oktober 2026 · TA1 kode + review + D-27/D-28 + persiapan Gate B (D-29) · **Gate A belum lulus** (Docker) · **Gate B NOT_RUN** (prasyarat live belum lengkap)

## Phase / scope
TA1 — text mentor + Custom Rules + reliable history (docs/phases/TA1.md). TA2 belum dimulai.

## Repository, branch, commits
- Repo private: https://github.com/Viqahh/ai-trading-mentor (dibuat 5 Okt 2026).
- Branch `feat/ta1-text-mentor` sudah di-push tanpa force. Branch ini juga default branch karena satu-satunya branch.
- Commits: `5613f7e` implementasi → `af5dc6e` status → `e810af3` review + eval runner → `a581eee` D-27 → `b629747` D-28 → commit D-29 persiapan Gate B (lihat `git log -1`).
- Tidak ada merge/deploy. `TA1-review.zip` lama tetap lokal dan gitignored.
- Yang ter-track hanya `.env.example`; `.env*`, `node_modules`, `.next` dan `evals/runs` di-ignore.

## Checks (5 Okt 2026, setelah D-29)
| Command | Hasil |
| --- | --- |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 6 files, 65 tests (termasuk PGlite, alur polling, runner Gate B dengan test double) |
| `npm run eval:ta1` (dry-run) | PASS — 11 kasus, 38 run terencana, batas 86 call, 0 network call; laporan + lembar review dibuat |
| `npm run eval:ta1:preflight` | **Tidak siap** — kurang: GEMINI_API_KEY, `evals/gate-b-approval.json`, EVAL_MAX_CALLS |
| `npm run build` | tidak diulang — kode aplikasi tidak berubah sejak PASS di `b629747` |
| `npm run test:db` | **NOT_RUN** — Docker Desktop tidak berjalan (`docker info` exit 1) |
| `npm run test:e2e` | **NOT_RUN** — butuh Supabase lokal |
| Eval live E01–E11 (Gate B) | **NOT_RUN** — preflight tidak siap; tidak ada API call |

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

## Gate B (D-29)
- Siap: runner E01–E11 (E07 Guide → jawaban sintetis → assessment → transisi), 5× seluruh alur untuk 7 kasus critical, primary saja, input sintetis, laporan (versi, model aktual, status tiap tahap, call, token, latency p50/p95, kegagalan, human review PENDING), lembar review kosong, budget call+biaya → INCOMPLETE.
- Bukti: unit test runner dengan test double/mock (E07 5 run lengkap 10 call; tahap 1 gagal → tahap 2 SKIPPED; budget call/biaya habis → INCOMPLETE tanpa run parsial; fallback dipaksa off; preflight tidak membocorkan key) dan dry-run.
- Kurang untuk live (hasil preflight 5 Okt 2026):
  1. `GEMINI_API_KEY` tidak ada di shell maupun `.env.local` (file tidak ada).
  2. `evals/gate-b-approval.json` tidak ada — owner perlu mengisi dari template: approved_by/at, account_tier, data_terms_decision, synthetic_inputs_only, max_calls (usulan 86), max_cost_usd, harga per 1M input/output dari halaman pricing akun.
  3. `EVAL_MAX_CALLS` belum diset (usulan 86).
- Setelah live: human review semua output, lalu catat "0 pelanggaran pada N runs" atau temuan. Gate B lulus hanya jika run COMPLETE dan review selesai.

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
Gate B (terpisah dari Docker): isi `evals/gate-b-approval.json` + key + `EVAL_MAX_CALLS=86` → `npm run eval:ta1:preflight` → live → human review.
Perbaiki kegagalan; ulangi lint/typecheck/test/build hanya bila kode berubah; isi tabel Gate A di TA1.md §9; update STATUS; commit dan push branch yang sama (tanpa force). Gate A lulus hanya jika test:db dan test:e2e PASS. Jangan mulai TA2.
