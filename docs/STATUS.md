# Status and handoff
Updated: 5 Oktober 2026 · TA1 kode + review selesai · **Gate A belum lulus** (Docker) · **Gate B NOT_RUN**

## Phase / scope
TA1 — text mentor + Custom Rules + reliable history (docs/phases/TA1.md). TA2 belum dimulai.

## Branch and commit
Branch `feat/ta1-text-mentor` (repo lokal). Commits: `5613f7e` (implementasi), `af5dc6e` (status), lalu commit review + eval runner (lihat `git log -1`). Paket review: `TA1-review.zip` (gitignored). Tidak ada push/merge/deploy.

## Checks (5 Okt 2026, setelah review)
| Command | Hasil |
| --- | --- |
| `npm run lint` | PASS (exit 0) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS — 5 files, 52 tests (state, contracts/prefs/validation/knowledge, fallback + SDK HTTP count, SQL migration di PGlite, eval runner) |
| `npm run eval:ta1` (dry-run) | PASS — 11 kasus, 0 network call, 3 deterministic check lulus (E04, E09, E11), 10 kasus provider siap; laporan `evals/runs/*.json` |
| `npm run build` | PASS (exit 0) |
| `npm run test:db` | **NOT_RUN** — Docker Desktop tidak berjalan (`docker info` exit 1) |
| `npm run test:e2e` | **NOT_RUN** — butuh Supabase lokal |
| Eval live E01–E11 (Gate B) | **NOT_RUN** — tanpa key/budget; tidak ada API call |

## Evidence by type
- **Mock/PGlite (dijalankan):**
  - state transitions dan allowlist intent;
  - validasi draft;
  - repair/fallback ≤2 call, timeout primary, retry SDK = 1 HTTP request;
  - migration + RPC di PGlite: grants, satu turn aktif, replay, payload mismatch, lease + token fencing, retry eligibility/stale, quota, revisions;
  - format laporan eval.
- **Static review saja:**
  - ownership per request dan isolasi service role;
  - JSON-only mutasi;
  - finish setelah exception pasca-claim;
  - penanganan error query existing.
- **Integrasi (ditulis, NOT_RUN):**
  - tests/db: Supabase Auth/PostgREST, E12–E16, ownership, log, delete in-flight, expired-lease view;
  - e2e: UI, keyboard, layout, refresh, cancel, PROVIDER_UNCONFIGURED, user B 404.
  - UI belum pernah dirender di browser.

## Review fixes (TA1.md §10)
- Non-GET wajib `application/json`.
- Error setelah claim selalu menutup turn sebagai FAILED; tidak ada lagi PENDING yang tertahan.
- `checkRequest` diulang terhadap state saat claim.
- Hasil finish NOT_FOUND (conversation dihapus saat in-flight) menjadi error, bukan envelope palsu.
- Error query existing-turn dilempar.
- PENDING dengan lease kedaluwarsa tampil FAILED retryable.

## Versions
Primary `gemini-3.8-flash` (belum pernah dipanggil), fallback disabled. `@google/genai` 2.27.0. Prompt `ta1-p1`, schema 1, knowledge `lessons-0.1-draft` (20 draft, 0 approved). Migration `20261004000001_mentor_ta1`.

## Decisions
D-25, D-26 (+ amend: eval runner via vitest entry). Kontrak selaras: DATA-CONTRACTS §4–§7, MENTOR-CONTRACT, ARCHITECTURE.

## Blockers
1. Docker Desktop tidak start → Gate A tidak bisa ditutup.
2. GEMINI_API_KEY + tier + budget tertulis + keputusan data terms → Gate B.
3. Reviewer materi → status approved.

## Resume setelah Docker pulih
```
npm install
npm run db:start
npm run db:reset          # migration + .env.local + dev users A/B
npm run test:db
npm run test:e2e
```
Lalu perbaiki kegagalan, jalankan ulang lint/typecheck/test/build hanya bila kode berubah, isi tabel Gate A di TA1.md §9 dengan hasil nyata, update STATUS, commit. Gate A lulus hanya jika test:db dan test:e2e PASS. TA1 tetap fase aktif; jangan mulai TA2.
