# Status and handoff
Updated: 5 Oktober 2026 · TA1 implementasi selesai secara kode; **Gate A belum lulus**, **Gate B NOT_RUN**

## Phase / scope
TA1 — text mentor + Custom Rules + reliable history (docs/phases/TA1.md). TA2 belum dimulai.

## Branch and commit
Branch `feat/ta1-text-mentor` (repo lokal baru). Commit implementasi: `5613f7e`. Commit ini hanya memperbarui STATUS. Tidak ada push/merge/deploy.

## Checks run (5 Okt 2026, pada 5613f7e)
| Command | Hasil |
| --- | --- |
| `npm run lint` | PASS (0 problems) |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 4 files, 48 tests (state 10, contracts/prefs/validation/knowledge 9, fallback + SDK HTTP count 22, SQL migration di PGlite 7) |
| `npm run build` | PASS (Next 16.3.8) |
| `npm run test:db` | **NOT_RUN** — Docker Desktop tidak start ("backend is not running" >20 menit); user memilih lanjut tanpa Docker |
| `npm run test:e2e` | **NOT_RUN** — butuh Supabase lokal (Docker) |
| Provider eval (Gate B) | **NOT_RUN** — tidak ada key/budget; tidak ada paid call |

## Versions
Model config: primary `gemini-3.8-flash` (belum pernah dipanggil), fallback disabled/kosong. SDK `@google/genai` 2.27.0 (Interactions, store=false, retry off). Prompt `ta1-p1`, response schema 1, knowledge `lessons-0.1-draft` (20 draft, 0 approved). Migration `20261004000001_mentor_ta1`.

## Feature status (jujur)
- Terbukti di unit/SQL tests:
  - state machine, allowlist intent, mode akhir ditentukan backend, suspend/resume guide;
  - validasi draft dan budget repair/fallback/timeout;
  - retry SDK = 1 HTTP request; error table; preferences checker; retrieval approved-only;
  - RPC claim/finish/save di PGlite: grants, satu turn aktif, replay, payload mismatch, lease + token fencing, retry eligibility/stale, quota, revisions.
- Ditulis tetapi **belum dijalankan**:
  - tests/db: service + Supabase Auth/PostgREST, ownership E15, E12–E16, log;
  - e2e: login, guide, refresh restore, keyboard di rules drawer, UI timeout, cancel, PROVIDER_UNCONFIGURED, user B 404, layout 1440/1280/1024/390.
- UI belum pernah dirender di browser (hanya build).
- Mentor AI nyata belum pernah dipanggil; tanpa key, server mengembalikan PROVIDER_UNCONFIGURED.
- Lessons: semua draft, tidak dikutip; jawaban berlabel "penjelasan umum".

## New decisions / deviations
- D-25: backend-only access, satu turn aktif + lease/token, urutan resolve turn, mode akhir oleh backend, RESUME_GUIDE, primary timeout, revision 0, Cancel = berhenti menunggu, kode error baru.
- D-26: deviasi implementasi — tanpa Tailwind, `service.ts`, PGlite untuk tes SQL, eval script ditunda, e2e via `MENTOR_TEST_PROVIDER`.
- Kontrak diselaraskan: DATA-CONTRACTS §4–§7, MENTOR-CONTRACT, ARCHITECTURE.

## Known limitations / blockers
1. **Docker Desktop** harus berjalan untuk `db:start`, `test:db`, `test:e2e`. Ini blocker utama Gate A.
2. GEMINI_API_KEY + account tier + budget tertulis + keputusan data terms untuk Gate B.
3. Reviewer materi untuk status approved.
4. Shape respons/error Interactions diverifikasi dari type defs + fetch mock, belum dari panggilan nyata; policy block belum dibedakan (fail-closed).
5. `.env.example` berisi password akun dev lokal (`*.test`, hanya Supabase lokal), bukan kredensial nyata.

## Next action
1. Jalankan Docker Desktop → `npm run db:start && npm run db:reset` → `npm run test:db` → `npm run test:e2e`. Perbaiki kegagalan, lalu isi tabel Gate A di TA1.md §9 dengan hasil nyata.
2. Setelah Gate A lulus: Gate B (butuh key/budget dari owner) sebelum pilot.
Next allowed phase: **tetap TA1** sampai Gate A lulus. TA2 tidak dimulai.
