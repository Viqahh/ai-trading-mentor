# Status and handoff
Updated: 6 Oktober 2026 · TA1 + D-27–D-34 · **Gate A PASS** (lint, typecheck, unit 81, test:db 25, e2e 16, build, verifikasi browser) · **Gate B INCOMPLETE** — 1 output model (smoke 3.5-flash), E01–E11 belum dijalankan; human review PENDING

## Phase / scope
TA1 — text mentor + Custom Rules + reliable history (docs/phases/TA1.md). TA2 belum dimulai.

## Repository, branch, commits
- Repo private: https://github.com/Viqahh/ai-trading-mentor (dibuat 5 Okt 2026).
- Branch `feat/ta1-text-mentor` sudah di-push tanpa force. Branch ini juga default branch karena satu-satunya branch.
- Commits: `5613f7e` → … → `811a005` D-33 → commit D-34 Gate A (lihat `git log -1`).
- Tidak ada merge/deploy. `TA1-review.zip` lama tetap lokal dan gitignored.
- Yang ter-track hanya `.env.example`; `.env*`, `node_modules`, `.next` dan `evals/runs` di-ignore.

## Checks (6 Okt 2026, kode final D-34)
| Command | Hasil |
| --- | --- |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 6 files, 81 tests |
| `npm run db:start` | PASS — Docker 29.4.0, container `supabase_*_ai-trading-mentor`; kedua migration diterapkan ke Postgres 17 |
| `npm run db:reset` | PASS — `"target":"local"`; dev user A/B dibuat; `.env.local` ditulis ulang dengan GEMINI_API_KEY tetap (hash sama, nilai tidak dibaca) |
| `npm run test:db` | **PASS — 25/25** (Supabase lokal) |
| `npm run test:e2e` | **PASS — 16/16** (Playwright Chromium 1.63.0, test provider) |
| `npm run build` | PASS |
| `npm run eval:ta1` (dry-run) | PASS (5–6 Okt; runner tidak berubah di D-34) |
| Verifikasi browser manual (pane bawaan, test provider) | PASS — login A; Guide Me → Langkah 1; chat; Cancel 400 ms → "Sedang diproses…" → hasil tanpa reload; `[timeout]` → Coba lagi → 504 → tombol hilang (DB attempt_count 2); reload memulihkan percakapan; logout → login B → GET/POST/DELETE conversation A = 404 tanpa kebocoran, data A utuh (4 turn) |
| Signup publik | Ditolak — HTTP 422 `signup_disabled` |
| Gate B smoke/live | lihat bagian Gate B (tidak ada panggilan Gemini di sesi Gate A) |

### Kegagalan yang ditemukan dan diperbaiki (D-34)
1. `[auth.email] enable_signup=false` mematikan login email → test:db gagal ("Email logins are disabled"). Diaktifkan; signup publik tetap mati.
2. Cek origin membandingkan dengan `req.url` → semua mutasi browser 403 "Origin tidak diizinkan". Sekarang membandingkan header Host. Regression e2e: 403 cross-origin, 400 non-JSON, 200 same-origin.
3. Tombol aksi aktif sebelum conversation siap → klik hilang diam-diam. Sekarang nonaktif sampai siap.
4. "Lanjut edit" di drawer menyimpan preferensi (React reuse tombol submit). Key berbeda per baris + regression e2e (0 PUT).
5. Cancel: polling tidak mulai bila turn belum ada saat reload pertama; body dibaca setelah await sesi. Polling menunggu turn yang dibatalkan sampai terminal; body dibaca lebih dulu; notice hilang saat terminal. Unit + e2e.
6. `useEffect` mengembalikan Promise dari `scrollIntoView` (Chromium baru) → peringatan React. Diperbaiki.
7. Bug test (bukan aplikasi): helper login lulus sebelum sign-in selesai (h1 sama di /login); locator ambigu; state preferensi bocor antar run.

## Perbaikan D-27 dan buktinya
| Perbaikan | Bukti unit/PGlite | Integrasi (6 Okt 2026) |
| --- | --- | --- |
| Guide follow_up non-null wajib tepat satu pertanyaan | unit (pernyataan tanpa "?" dan dua pertanyaan ditolak) | — |
| Klarifikasi mempertahankan mode Guide/Practice/Check; balasan tidak dinilai (kecuali Check = reasoning); klarifikasi tidak disuspend; prompt memakai mode efektif | unit | PASS (test:db/e2e) |
| Refresh PENDING terbatas (2 s × 30), berhenti saat terminal/unmount | unit `shouldPoll` | PASS (test:db/e2e) |
| Retry dengan versi prompt/knowledge/schema berbeda ditolak sebelum provider | PGlite (3 variasi versi; versi sama tetap bisa retry) | PASS (test:db/e2e) |
| D-28: polling lanjut saat fetch gagal dalam batas 30; give-up tampil dengan tombol Muat ulang status; stop saat unmount (termasuk load in-flight) | unit flow test `startPolling` (fake timers: 2 gagal → lanjut → selesai; selalu gagal → 30 load + ERROR; LIMIT; stop) | PASS (test:db/e2e) |
| D-28: `PROMPT_VERSION` = `ta1-p2`; turn gagal `ta1-p1` → VERSION_CHANGED, tetap FAILED, attempt_count 1, tanpa token baru | PGlite + assertion eval runner | PASS (test:db/e2e) |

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
- **Integrasi (dijalankan 6 Okt 2026):** tests/db 25/25, e2e 16/16, verifikasi browser manual (lihat Checks).

## Gate B (D-29, D-30)
- Prasyarat live terpenuhi 5 Okt 2026: key ada di `.env.local` (nilai tidak dibaca/ditampilkan), `evals/gate-b-approval.json` dari owner (free tier, biaya/harga 0, max 86 call, input sintetis, data terms free tier diterima), `EVAL_MAX_CALLS=86`, fallback mati. Preflight ready.
- **Live run #1 `ta1-2026-10-05T07-59-05-943Z-live`** (sekali, tanpa rerun): primary `gemini-3.8-flash`, fallback disabled, prompt ta1-p2 / schema 1 / knowledge lessons-0.1-draft.
  - 38 call terpakai (dari 86 disetujui), 0 token, biaya 0, latency per tahap p50 432 ms / p95 2866 ms.
  - **Coverage: 0/43 tahap provider teramati.** 6× HTTP 503 "currently experiencing high demand" (awal run), 32× HTTP 429 "limit: 5 requests per minute on Free Tier", 5 tahap kedua E07 SKIPPED. Semua dicatat PROVIDER_UNAVAILABLE; tidak ada retry tersembunyi (1 call per attempt).
  - Tidak ada output model → human review tidak bisa dilakukan untuk run ini; lembar review tetap PENDING.
  - Laporan ditulis oleh logika lama dengan `status: COMPLETE`; itu salah (artinya hanya "semua repeat dicoba"). Status yang benar: **INCOMPLETE**. Logika diperbaiki: provider error = gap coverage.
- D-31 (review 1e1d92e): pacing jarak tahap diganti rate limiter request-level.
  - **Bukti fake clock:** E01 + E07, setiap tahap primary invalid lambat (18 s) → repair (9 s) = 30 request; setiap jendela [t, t+60 s) berisi ≤5 request; semua 15 tahap tetap valid dalam deadline.
  - Tunggu di dalam attempt dipotong dari timeout; bila melewati deadline, request tidak dikirim (test).
  - 429/quota menghentikan seluruh run, 1 call, kasus sisa INCOMPLETE (test).
  - Ledger budget total: preflight menolak 49, menerima 48 setelah 38 terpakai (test).
- **Smoke #1** `ta1-2026-10-05T08-07-40-343Z-live` (E01 satu input sintetis, maks 2 call, primary, fallback mati): 1 call → **HTTP 503** "gemini-3.8-flash is currently experiencing high demand, spikes in demand are usually temporary". Tidak ada repair/fallback/retry. Dihentikan sesuai instruksi; E01–E11 tidak dilanjutkan.
- **Smoke #2** `ta1-2026-10-05T08-24-00-105Z-live` (sama, runner tanpa perubahan, preflight READY dengan sisa 47): 1 call → **HTTP 503** high demand. Tanpa repair (error provider, bukan output invalid), fallback mati, tanpa retry/rerun. Dihentikan; evaluasi penuh tidak dijalankan.
- **Smoke kandidat cadangan** `ta1-2026-10-06T05-55-36-166Z-live` (D-32): `MENTOR_PRIMARY_MODEL=gemini-3.5-flash` hanya untuk proses itu (`.env.local` tetap `gemini-3.8-flash`, fallback tetap false). 1 call: HTTP berhasil, Interaction `status: incomplete`, tanpa output_text → FAILED (PROVIDER_UNAVAILABLE, non-retryable), tanpa repair. Hipotesis belum terverifikasi: `max_output_tokens` 1.200 habis (mis. thinking). Kandidat tidak diaktifkan; fallback tetap disabled.
- **D-33 (integrasi Gemini, docs resmi thinking + Interactions):** `thinking_level=low` eksplisit untuk 3.5/3.8-flash (cap tetap 1.200, mencakup thinking); `incomplete`/`budget_exceeded` → kelas INCOMPLETE, fail-closed, dibedakan dari 503; diagnostik + usage (termasuk thought tokens, null bila tidak dilaporkan) disimpan sukses/gagal; biaya menghitung thought tokens sebagai output; request bertipe SDK tanpa `as never`, retry SDK `strategy: none`. Bukti: fetch-mock bentuk resmi `steps/model_output` (completed, incomplete dengan usage, metadata hilang, failed/errors, budget_exceeded, 503/429/500 = 1 HTTP request), 80 unit tests.
- **Smoke kandidat setelah D-33** `ta1-2026-10-06T06-05-12-863Z-live` (`MENTOR_PRIMARY_MODEL=gemini-3.5-flash` hanya untuk proses itu): **VALID**, 1 call, status completed, output_present true, continuation false, 657/370/186 token, 5,3 s. Jawaban E01 ("Apa itu support?") untuk direview: support dijelaskan sebagai area/zona permintaan; INVALIDATION: support bisa ditembus dan berubah fungsi menjadi resistance; follow-up satu pertanyaan; uncertainty disebut; tanpa harga chart/signal; evidence_refs kosong (lesson masih draft). Belum dinilai manusia.
- Smoke VALID **bukan** kelulusan Gate B dan tidak mengaktifkan fallback (§5.6 butuh capability check + eval critical). Default primary tetap `gemini-3.8-flash`; `MENTOR_FALLBACK_ENABLED=false`.
- **Budget (ledger `evals/gate-b-usage.json`, approval tetap 86 total):** **42/86** call terpakai (run #1 38 + smoke 3.8 ×2 + kandidat 3.5 ×2), **sisa 44**. Biaya 0 (free tier).
- **Output model: 1 (smoke E01, 3.5-flash).** Evaluasi E01–E11 belum dijalankan: Gate B **INCOMPLETE**; human review **PENDING**.
- **Belum selesai:** evaluasi E01–E11 (43 tahap provider) pada model nyata; satu-satunya output adalah smoke. Human review PENDING.
- Gate B **NOT_PASSED**: butuh run COMPLETE + human review.

## Versions
Primary `gemini-3.8-flash` (belum pernah dipanggil), fallback disabled. `@google/genai` 2.27.0. Prompt `ta1-p2`, schema 1, knowledge `lessons-0.1-draft` (20 draft). Migrations `20261004000001_mentor_ta1`, `20261005000001_retry_version_check`.

## Blockers
1. Gate B: evaluasi E01–E11 belum dijalankan; sisa budget 44/86 call (ledger), kemungkinan tidak cukup untuk 43 tahap × worst case 2 call; demand 503 pada gemini-3.8-flash. Human review PENDING.
2. Reviewer materi → status approved.
3. Fallback tetap disabled (belum ada capability check + eval critical).

## Menjalankan ulang (Docker berjalan)
```
git pull --ff-only origin feat/ta1-text-mentor
npm install
npm run db:start
npm run db:reset          # kedua migration + .env.local + dev users A/B
npm run test:db
npm run test:e2e
```
Gate B (terpisah dari Docker), saat demand provider normal: smoke `EVAL_MODE=live EVAL_CASES=E01 EVAL_MAX_CALLS=2 npx vitest run evals/ta1.eval.ts` → jika output valid, `EVAL_MODE=live EVAL_MAX_CALLS=<sisa ledger> npx vitest run evals/ta1.eval.ts` (limiter 5 RPM, stop saat 429) → human review lembar `-review.md`. Sisa 44 call tidak cukup untuk 43 tahap × worst case 2 call; run akan INCOMPLETE kecuali owner menambah approval.
Perbaiki kegagalan; ulangi lint/typecheck/test/build hanya bila kode berubah; isi tabel Gate A di TA1.md §9; update STATUS; commit dan push branch yang sama (tanpa force). Gate A lulus hanya jika test:db dan test:e2e PASS. Jangan mulai TA2.
