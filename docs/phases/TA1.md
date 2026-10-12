# TA1 — Text mentor + Custom Rules + reliable history
Spec TA0 (4 Okt 2026) → direvisi TA0-review → dikoreksi dan diimplementasikan 5 Okt 2026 (D-25, D-26).
Perbaikan review e810af3: D-27.
Status: **IMPLEMENTED · Gate A PASS (6 Okt 2026)** · **Gate B INCOMPLETE** (lihat §9 Gate B).

## 1. Goal dan dependencies
Prototype lokal terisolasi (D-13) dengan mentor text-only: chat trading, Guide Me, Check My Analysis, Practice, Custom Rules berversi, history yang pulih saat refresh, retry tanpa duplikasi, ownership server-side. Tanpa chart data.
Status terkini 6 Okt 2026: Docker/Supabase lokal berjalan pada Mac; API key dan approval free tier sudah tersedia. Gate A PASS. Gate B ta1-p3 belum dievaluasi (0/43); ledger 64/86, sisa 22. Reviewer materi dan source host belum tersedia. Riwayat kendala sesi implementasi tetap di §10; urutan resume di WORK-NEXT.

## 2. Scope
**In:** Next.js app; runtime schemas; pure state machine; preferences compiler; GeminiProvider (Interactions API) + test double; draft validation + 1 repair / 1 fallback; Supabase lokal (auth, migration, RPC atomik, quota); API `/api/mentor/*`; panel mentor + drawer Custom Rules; 20 lesson draft + retrieval baseline; tests unit/SQL/DB/e2e.
**Excluded (tetap):** chart data/fixture OHLC, Explain Chart nyata (hanya NEEDS_CONTEXT), anotasi, upload image/attachments endpoint, tab switching, pin, compare, streaming, adaptive profile/memory, lesson hub, vector DB/embeddings, fine-tuning, provider kedua, hosted deploy, perubahan host/VSignal, paid API call otomatis.
**Ditunda dari spec awal (D-26):** `MENTOR_API_MODE` dihapus (hanya Interactions); feature flag `MENTOR_MODES_DISABLED` belum dibuat (rollback = revert commit, migration additive).

## 3. PRD requirements
| ID | Cakupan TA1 |
| --- | --- |
| FR-01 | Scope trading, OUT_OF_SCOPE singkat, klarifikasi ambiguity |
| FR-02 | Konsep saja; Explain Chart → NEEDS_CONTEXT tanpa provider call |
| FR-03 | Satu pertanyaan/langkah, assess sebelum lanjut, "Jelaskan saja", "Keluar", suspend/lanjutkan |
| FR-04 | AWAITING_REASONING bila tanpa alasan; koreksi spesifik |
| FR-05 | Satu soal, feedback; tanpa ranking/progress |
| FR-06 | Save/Reset/Cancel, revision immutable, berlaku turn berikut, invariant tetap |
| FR-12 | Ownership, refresh restore, retry idempotent |
| FR-13 | Parsial: chip "Belajar konsep · tanpa chart"; tanpa chip chart palsu |

## 4. Files (aktual)
```
package.json package-lock.json tsconfig.json next.config.ts eslint.config.mjs vitest.config.ts playwright.config.ts .env.example .gitignore
supabase/config.toml  supabase/migrations/{20261004000001_mentor_ta1,20261005000001_retry_version_check}.sql
scripts/dev-setup.ts                 # lokal: tulis .env.local dari `supabase status`, buat dev user A/B
src/proxy.ts                         # refresh session + redirect halaman; bukan auth check API
src/app/{layout.tsx,page.tsx,globals.css,login/page.tsx}
src/app/api/mentor/handler.ts        # origin check, session per request, error body
src/app/api/mentor/conversations/route.ts, [id]/route.ts, [id]/turns/route.ts, preferences/route.ts
src/mentor/contracts/{preferences,turn,errors}.ts
src/mentor/core/{state,validate,generate,compile,config}.ts
src/mentor/providers/{gemini,test-double}.ts
src/mentor/knowledge/{lessons.json,retrieve.ts}
src/mentor/storage/supabase.ts       # admin client (server) + sessionUserId()
src/mentor/service.ts                # conversations, preferences, runTurn (claim → generate → finish)
src/mentor/ui/{MentorApp,RulesDrawer}.tsx  src/mentor/ui/poll.ts (startPolling)
tests/unit/{state,contracts,provider-fallback,sql-rpc,eval-runner,poll}.test.ts  tests/db/turns.test.ts  e2e/mentor.spec.ts
evals/ta1.ts (runner Gate B, review sheet, preflight)  evals/ta1.eval.ts (entry)  evals/gate-b-approval.example.json (template, diisi owner)
```
Deviasi dari daftar TA0 (D-26): validation → `core/validate.ts`, pipeline → `service.ts` (tanpa repo layer terpisah), UI jadi 2 komponen, CSS biasa tanpa Tailwind, satu tabel preference revisions (tanpa tabel `mentor_preferences` terpisah).

## 5. Contracts
### 5.1 Runtime schemas (`src/mentor/contracts`, zod 4)
- `Preferences` = default MENTOR-CONTRACT (enums, focus_topics unik 0–6, additional_instruction ≤500 teks biasa). **Revision 0 = default yang belum pernah disimpan, diterima oleh turn dan PUT** (`expected_revision: 0`).
- `ContextRef`: server membuat `TEXT_ONLY_CONTEXT`; client tidak mengirim metadata. `contexts` selain TEXT_ONLY atau `attachment_id` → 422 FEATURE_UNAVAILABLE.
- `LearningState` {mode, learning_state, pending {mode GUIDE|PRACTICE|CHECK_ANALYSIS, question, step, kind?: QUESTION|CLARIFICATION} | null, suspended_pending | null}. `kind` absen = QUESTION; CLARIFICATION memakai step 0.
- `TurnRequest` (strict) {client_turn_id uuid, expected_state_version, action: ASK|GUIDE_ME|CHECK_ANALYSIS|PRACTICE|EXPLAIN_CHART|EXPLAIN_DIRECTLY|EXIT_GUIDE|RESUME_GUIDE, message ≤4000, contexts ≤1, preferences_revision ≥0}. Field lain (mis. user_id) ditolak.
- `TutorDraft` (strict): {turn_intent, assessment, sections 1–6, follow_up, evidence_refs, annotation_proposals, uncertainties}. **Tanpa `mode`** — model tidak bisa mengirimnya (D-25). JSON Schema provider = `z.toJSONSchema` disaring ke subset terdokumentasi (nullable → `type: [T, "null"]`), diuji.
- `Envelope` (DATA-CONTRACTS §4) dengan `content.mode` dari backend, `state`, `state_version`.
- Error: satu tabel `contracts/errors.ts` = DATA-CONTRACTS §6 (diuji baris per baris).

### 5.2 State machine (`core/state.ts`, pure) — backend menentukan mode akhir
Model hanya mengusulkan `turn_intent`/`assessment`. `applyDraft(state, action, draft)` memvalidasi allowlist lalu menghitung `{status, content.mode, next}`; usulan tidak valid → draft invalid (repair/FAILED), tidak pernah menjadi state.

Allowlist:
| Action | State | turn_intent diterima |
| --- | --- | --- |
| ASK | AWAITING_ANSWER / AWAITING_REASONING | ANSWER_TO_PENDING, NEW_QUESTION, OUT_OF_SCOPE, NEEDS_CLARIFICATION |
| ASK | lainnya | NEW_QUESTION, OUT_OF_SCOPE, NEEDS_CLARIFICATION |
| CHECK_ANALYSIS + reasoning | semua | ANSWER_TO_PENDING, OUT_OF_SCOPE, NEEDS_CLARIFICATION |
| GUIDE_ME / PRACTICE / EXPLAIN_DIRECTLY | semua | NEW_QUESTION, OUT_OF_SCOPE, NEEDS_CLARIFICATION |
`assessment` wajib non-null hanya untuk ANSWER_TO_PENDING; selain itu null. follow_up ≤1 tanda tanya.

Transitions:
- **ASK saat Guide/Practice/Check aktif:** ANSWER_TO_PENDING → mode akhir = mode pending (dinilai; GUIDE lanjut step+1 bila ada follow_up, else COMPLETE; PRACTICE → COMPLETE dan follow_up wajib null; CHECK → FEEDBACK). **NEW_QUESTION → mode akhir QUESTION**, tidak dinilai, pending dipindah ke `suspended_pending`. NEEDS_CLARIFICATION → state tetap. OUT_OF_SCOPE → status OUT_OF_SCOPE, state tetap.
- **RESUME_GUIDE** (deterministik): suspended → pending, AWAITING_ANSWER/AWAITING_REASONING, pertanyaan diulang. Tanpa suspended → 422.
- GUIDE_ME / PRACTICE: follow_up wajib tepat satu pertanyaan → AWAITING_ANSWER step 1; pending lama disuspend.
- **Klarifikasi (D-27):** GUIDE_ME / PRACTICE / CHECK_ANALYSIS + NEEDS_CLARIFICATION → NEEDS_CONTEXT dengan pending `{mode, question: follow_up, step: 0, kind: CLARIFICATION}`. Balasan ASK diperlakukan sebagai action asal (`effectiveAction`): Guide/Practice dimulai (allowlist tanpa ANSWER_TO_PENDING → tidak dinilai); Check menilai balasan sebagai reasoning. Klarifikasi tidak pernah masuk `suspended_pending`. Prompt memakai mode efektif.
- **Lanjutan Guide (D-27):** follow_up non-null pada jawaban Guide wajib tepat satu pertanyaan untuk menjadi langkah berikutnya; null → COMPLETE; selain itu draft invalid.
- EXPLAIN_DIRECTLY → READY, pending dihapus (override ask_before_answer untuk giliran itu).
- EXIT_GUIDE → READY, pending & suspended dihapus (deterministik).
- CHECK_ANALYSIS tanpa reasoning → AWAITING_REASONING (deterministik); dengan reasoning → FEEDBACK.
- EXPLAIN_CHART → NEEDS_CONTEXT (deterministik), pending disuspend.
- **Action eksplisit tetap tunduk pada product invariants:** semua action provider memakai policy + validator yang sama; OUT_OF_SCOPE berlaku juga untuk tombol; preferensi/instruksi tambahan masuk sebagai data tidak tepercaya.
- Gagal → state & state_version tidak berubah. Setiap turn sukses menaikkan state_version.

### 5.3 API (`/api/mentor`)
| Method/path | Behavior |
| --- | --- |
| POST /conversations | {title?} → {conversation_id, state, state_version} |
| GET /conversations/:id?cursor=&limit= | 25 default, max 100; turns kronologis {status, envelope tervalidasi, error}; non-owner → 404 |
| DELETE /conversations/:id | hapus conversation + turns |
| POST /conversations/:id/turns | TurnRequest → Envelope (§5.5) |
| GET /preferences, PUT /preferences | {config, revision}; PUT {config, expected_revision} → revision+1; 409 PREFERENCES_CONFLICT; 422 PREFERENCES_UNSUPPORTED |
Setiap handler: Origin harus sama untuk non-GET (403), `auth.getUser()` per request (401), user id hanya dari session.

### 5.4 Persistence — backend-only (D-25)
- Tabel: `mentor_preference_revisions` (insert-only, pk user+revision), `mentor_conversations` (state, state_version), `mentor_turns`, `mentor_usage_daily`.
- `mentor_turns`: client_turn_id unik per conversation, `request_hash` (action+message+contexts), `base_state_version`, `preferences_revision` + versi knowledge/prompt/schema terikat, `status`, `attempt_count`, `attempt_token`, `lease_expires_at`, `model_used`, `fallback_used/reason`, `provider_calls` jsonb, `envelope` (hanya setelah validasi), `error`.
- **Unique partial index: maksimal satu turn PENDING per conversation**, apa pun client_turn_id-nya.
- **Akses:** RLS aktif tanpa policy + `revoke all` tabel dan `revoke execute` RPC dari anon/authenticated. Hanya service_role (server) yang menulis/membaca; setiap query/RPC membawa owner id dari session dan memfilter/mengunci berdasarkan owner. State, envelope, status/attempt/provider calls, quota dan revisions hanya ditulis RPC/server.
- RPC (masing-masing satu transaksi pendek; **tidak ada transaksi terbuka selama provider call**):
  - `mentor_claim_turn`: lock conversation milik owner → pulihkan lease kedaluwarsa (FAILED, retryable) → **resolve client_turn_id existing**: payload beda → IDEMPOTENCY_CONFLICT; selesai → REPLAY (tanpa quota); PENDING → TURN_ACTIVE; FAILED → retry hanya jika retryable, attempt_count < 2, conversation.state_version = base_state_version (tidak stale), **versi prompt/knowledge/schema sama dengan versi server** (else VERSION_CHANGED → 409 non-retryable, sebelum provider; D-27), dan tidak ada turn aktif lain; retry memakai input terikat dan token baru → **turn baru**: TURN_ACTIVE jika ada PENDING → revision terbaru (PREFERENCES_CONFLICT) → expected_state_version (STATE_CONFLICT) → quota atomik (hanya action yang butuh provider) → insert PENDING dengan attempt_token + lease 45 detik.
  - `mentor_finish_turn`: lock conversation lalu turn (urutan sama dengan claim) → hanya pemegang `attempt_token` aktif yang boleh menulis (else STALE_ATTEMPT) → FAILED tanpa mengubah state; sukses menulis state + state_version+1 + envelope.
  - `mentor_save_preferences`: advisory lock per user, optimistic `expected_revision`, insert revision baru.

### 5.5 Turn pipeline (`service.ts → runTurn`)
1. Session user (route). Parse request; attachment/chart context → FEATURE_UNAVAILABLE.
2. Ownership conversation (404) → cari client_turn_id existing.
3. Hanya untuk turn baru: aturan input (`checkRequest`). Turn baru atau FAILED yang butuh provider tanpa provider → 503 PROVIDER_UNCONFIGURED **tanpa membuat turn dan tanpa quota**.
4. `mentor_claim_turn` (urutan §5.4). REPLAY → kembalikan envelope tersimpan; tidak ada provider call.
5. Pakai input terikat dari baris turn (action, message, preferences_revision).
6. Deterministik → outcome langsung. Provider → preferences revision terikat, ≤3 lesson approved, history ≤8 turn, compile, `generate()` (§5.6), `checkDraft` (schema, refs, context ids, tanpa anotasi, ≤600 kata, allowlist/transition).
7. `mentor_finish_turn`; log satu baris JSON. STALE_ATTEMPT → 409 TURN_ACTIVE; konflik state → 409 STATE_CONFLICT non-retryable.

### 5.6 Provider, timeout dan fallback (D-24, D-25)
- `geminiProvider(apiKey)` (D-33): `client.interactions.create({model, system_instruction, input, response_format:{type:'text', mime_type:'application/json', schema}, store:false, generation_config:{max_output_tokens:1200, thinking_level:'low'}}, {retries:{strategy:'none'}, timeout_ms, fetch_options:{signal}})`, bertipe SDK 2.27.0. `thinking_level=low` hanya untuk gemini-3.5-flash dan gemini-3.8-flash; `max_output_tokens` mencakup thinking. Cap dari `MENTOR_MAX_OUTPUT_TOKENS` (default 1.200; kandidat eval 2.400, D-36, belum terverifikasi model nyata); reservasi budget eval memakai cap ini. Teks dari `steps[model_output].content[text]` (SDK `output_text`). **Fetch mock: tepat 1 HTTP request per call** untuk 503/429/500/network error.
- Status interaction: `completed` + teks → sukses; `incomplete`/`budget_exceeded` → `INCOMPLETE` (bukan 503; OUTPUT_INVALID non-retryable; tanpa repair, fallback, continuation, atau output parsial); lainnya → UNKNOWN. Diagnostik per call (model, status, http_status, error_codes, input/output/thought tokens, output_present, continuation_token_present; null = tidak dilaporkan) tersimpan di call record, log dan laporan eval.
- **Timeout:** deadline attempt 30 detik untuk semua call. Primary memakai timeout sendiri `min(20 s, sisa)`; call kedua (repair ATAU fallback) hanya jika sisa ≥ 8 detik dan memakai sisa waktu itu. Maksimal **2 call**: primary + repair ATAU fallback.
- Fallback: `MENTOR_FALLBACK_ENABLED=false` default; aktif hanya setelah capability check + eval slice critical lulus dan dicatat. Eligible hanya kelas sementara (5xx, 429 rate yang jelas, network, deadline per-call); fail-closed untuk auth, quota/billing, request invalid, 404 model, policy block, error tak dikenal. Input/schema/validator byte-identik; tidak ada repair setelah fallback.
- Config invalid (enabled tanpa model, fallback = primary) → error jelas. Test double hanya bila `MENTOR_TEST_PROVIDER=1` dan `NODE_ENV≠production`, ditandai badge "TEST PROVIDER · bukan AI nyata".
- Log: request_id, pseudonymous owner, model_requested/model_used/fallback_reason, call_count, per call {purpose, model, outcome, error_class, latency_ms, tokens}, versi; tanpa isi chat. Juga tersimpan di `mentor_turns.provider_calls`.

### 5.7 Preferences
`compilePreferences` deterministik (snapshot test). `checkAdditionalInstruction` menolak override invariant yang jelas (signal/entry/TP/SL akun, selalu setujui, abaikan aturan, hilangkan ketidakpastian, janji hasil) → 422 dengan alasan. Sisanya dikirim sebagai data tidak tepercaya.

## 6. UI
- `/login` (dev user lokal). `/`: tanpa status palsu; area chart = empty state + tab disabled dengan alasan; panel 400px (grid header/context/conversation/composer; scroll hanya conversation). <1024px: satu kolom.
- Welcome 4 actions; setelah chat aktif → menu "Mode". Chip "Belajar konsep · tanpa chart"; Pin/Compare/Upload disabled dengan alasan.
- Guided: label langkah, pertanyaan, "Jelaskan saja", "Keluar"; "Lanjutkan panduan" bila ada suspended. D-39: blok pertanyaan aktif/resume berada di dalam conversation yang scroll, bukan baris fixed tambahan yang menyusutkan history. Bubble tidak di-shrink; composer default 2 baris (resize max 160px), alasan upload TA3 di title/aria-describedby agar Kirim tetap satu baris.
- **Refresh status terbatas (D-27):** selama ada turn PENDING (setelah Cancel atau reload di tengah turn), UI memuat ulang conversation tiap 2 detik, maksimal 30 kali (> lease 45 detik; lease kedaluwarsa tampil FAILED retryable). Fetch gagal sementara tetap dilanjutkan dalam batas yang sama (D-28). Berhenti saat semua turn terminal atau saat unmount (termasuk load yang sedang berjalan). Jika batas habis: alert "Gagal memperbarui status pesan" / "Status pesan belum berubah" dengan tombol **Muat ulang status** — tidak berhenti diam-diam.
- Klarifikasi tampil sebagai "Klarifikasi sebelum <mode>" dengan tombol Keluar (tanpa Jelaskan saja).
- **Cancel = berhenti menunggu, bukan menghentikan proses server.** Request di server tetap berjalan sampai selesai/gagal dalam deadline 30 detik dan hasilnya tersimpan; refresh atau "Coba lagi" (client_turn_id sama) mengambilnya sebagai replay. Input draft dipertahankan sampai ada envelope valid.
- Error per code; "Coba lagi" hanya untuk error retryable. PROVIDER_UNCONFIGURED tanpa retry.
- Drawer "Preferensi Mentor" (native `<dialog>`: focus trap, Escape, focus restore): Save/Batal/Reset default, konfirmasi buang perubahan, alasan PREFERENCES_UNSUPPORTED inline, notice tersimpan, chip "Custom rules active".
- Draft lessons tidak pernah dikutip; jawaban tanpa materi approved berlabel "Penjelasan umum · bukan materi terkurasi".

## 7. Tasks
- [x] 0. git init, branch `feat/ta1-text-mentor`.
- [x] 1. Scaffold Next 16 + TS strict + ESLint, versi exact.
- [x] 2. Contracts + tests.
- [x] 3. State machine + tests.
- [x] 4. Preferences compiler/checker + tests.
- [x] 5. GeminiProvider, retry off (HTTP count test), eligibility, fallback loop + tests §8.1.
- [x] 6. Validation + repair (berbagi budget) + tests.
- [x] 7. 20 lesson draft + retrieval + tests.
- [x] 8. Migration + RPC; SQL tests di PGlite; DB tests di Supabase lokal **25/25 PASS** (6 Okt 2026).
- [x] 9. service + routes; tests/db terhadap Supabase lokal PASS.
- [x] 10. UI + login; e2e Playwright **16/16 PASS** + verifikasi manual di browser (6 Okt 2026).
- [x] 11. Runner eval E01–E11 (`evals/ta1.ts`): dry-run tanpa network PASS; live mode ditulis, dibatasi `EVAL_MAX_CALLS`, **NOT_RUN**.
- [x] 13. Review implementasi (5 Okt 2026) + perbaikan; lihat §10.
- [x] 12. Docs/STATUS/checklist.

## 8. Commands
```
npm run lint            # eslint
npm run typecheck       # tsc --noEmit
npm test                # vitest run tests/unit (termasuk SQL migration di PGlite, tanpa Docker)
npm run db:start        # supabase start (Docker)
npm run db:reset        # supabase db reset + scripts/dev-setup.ts (.env.local + dev users)
npm run test:db         # vitest run tests/db (butuh db:start + db:reset)
npm run test:e2e        # playwright, next dev :3100 dengan MENTOR_TEST_PROVIDER=1 (butuh Supabase lokal)
npm run build           # next build
npm run eval:ta1        # dry-run E01–E11, tanpa network; laporan + lembar review di evals/runs/ (gitignored)
npm run eval:ta1:preflight   # cek prasyarat live tanpa menampilkan nilai secret
EVAL_MODE=live EVAL_MAX_CALLS=86 npx vitest run evals/ta1.eval.ts   # Gate B saja, setelah preflight ready
```
Required checks: lint, typecheck, test, test:db, test:e2e, build.

### 8.1 Mock tests fallback (`tests/unit/provider-fallback.test.ts`)
| Kasus | Status |
| --- | --- |
| Primary success: 1 call | PASS |
| Primary 503 → fallback success; input/system/schema identik; validator sama | PASS |
| Primary 503 → fallback 503: 2 call, retryable, tanpa call ketiga | PASS |
| Fallback output invalid: tanpa repair | PASS |
| Tidak eligible: 400, 401, 403, 429 quota, 404, policy block, unknown → 1 call | PASS |
| Primary invalid → repair di primary, tanpa fallback, ≤2 call | PASS |
| Fallback disabled; sisa < 8 s → tanpa fallback, 504 | PASS |
| Primary timeout 20 s, fallback mendapat 10 s sisa | PASS |
| Retry SDK: 1 HTTP request untuk 503/429/500/network | PASS |
| Config invalid; test provider mati di production | PASS |
| Log/turn record berisi model, call count, latency, tokens | Unit PASS (CallRecord); log+DB **NOT_RUN** (tests/db) |
Mock membuktikan mekanika, bukan kualitas model.

## 9. Acceptance — dua gate
Mock/test double hanya membuktikan mekanika aplikasi, bukan kualitas mengajar atau ketepatan intent model nyata.

### Gate A — Engineering (status: **PASS — 6 Okt 2026**)
Semua bukti berasal dari test provider (`MENTOR_TEST_PROVIDER=1`) dan Supabase lokal (`supabase_*_ai-trading-mentor`); tidak ada panggilan Gemini. Ini membuktikan mekanika aplikasi, bukan kualitas mentor (Gate B).
| Kriteria | Bukti (dijalankan) | Status |
| --- | --- | --- |
| Refresh memulihkan conversation dan preferences | e2e guide (reload → pesan tetap), e2e rules (reload → "Custom rules active", Teknis tercentang); browser manual (reload memulihkan 3 turn) | PASS |
| Guide: tepat 1 pertanyaan, dinilai sebelum lanjut, Jelaskan saja / Keluar | unit state; tests/db flow; e2e guide (Langkah 1 → "Sebagian tepat" → Langkah 2 → Jelaskan saja) | PASS |
| ASK saat Guide: NEW_QUESTION → QUESTION, pending disuspend & bisa dilanjutkan | unit; tests/db flow (suspend → RESUME_GUIDE → EXIT) | PASS |
| Klarifikasi mempertahankan mode (D-27) | unit; tests/db; e2e "clarification before Guide Me" | PASS |
| Intent/assessment di luar allowlist ditolak, state tetap | unit; tests/db | PASS |
| Check My Analysis tanpa alasan → AWAITING_REASONING tanpa provider | unit; e2e | PASS |
| E12 revision in-flight vs berikutnya | tests/db (in-flight rev1, rev2 untuk turn berikut) | PASS |
| E13 double send / replay: 1 turn, 1 call, tanpa quota | PGlite + tests/db (concurrent same id → TURN_ACTIVE, 1 provider call) | PASS |
| Satu turn aktif per conversation, payload mismatch, resolve sebelum revision | PGlite + tests/db | PASS |
| Retry: eligible, tidak stale, input terikat, maks 2 attempt, versi berubah ditolak | PGlite + tests/db; browser manual: `[timeout]` → Coba lagi → 504 lagi → tombol hilang, DB `attempt_count=2` | PASS |
| Lease kedaluwarsa dipulihkan; token lama tidak bisa menimpa; expired tampil retryable | PGlite + tests/db | PASS |
| E14 output invalid tidak dirender, state tetap | unit + tests/db | PASS |
| E15 isolasi user (API + akses tabel/RPC langsung) | tests/db (browser roles ditolak, B → 404); e2e user B 404; browser manual: B GET/POST/DELETE pada conversation A → 404, tanpa kebocoran, data A utuh | PASS |
| E16 timeout → 504, input tetap, ≤2 call | unit + tests/db + e2e (input tetap di composer) | PASS |
| Fallback §8.1 + retry SDK 0 + ≤2 call | unit fetch-mock | PASS |
| PREFERENCES_UNSUPPORTED dengan alasan | unit + tests/db + e2e | PASS |
| Error codes = DATA-CONTRACTS §6; CSRF (origin, JSON-only) | unit; e2e mutations (403 cross-origin, 400 non-JSON, 200 same-origin) | PASS |
| Explain Chart NEEDS_CONTEXT; tanpa klaim live/connected | unit + e2e | PASS |
| Tanpa key → PROVIDER_UNCONFIGURED, tanpa turn/quota | tests/db + e2e (render jujur) | PASS |
| Polling PENDING terbatas; Cancel = berhenti menunggu; hasil muncul tanpa reload | unit `startPolling`; e2e cancel (400 ms) → "Sedang diproses…" → hasil tanpa reload, notice hilang; browser manual sama | PASS |
| Keyboard drawer (Escape → konfirmasi, Lanjut edit tidak menyimpan, focus restore), kontrol ≥44px, layout 1440/1280/1024/390 | e2e rules + 4 e2e layout | PASS |
| lint, typecheck, test (81), test:db (25), test:e2e (16), build | dijalankan 6 Okt 2026 pada kode final | PASS |
Catatan: Cancel yang sangat cepat (sebelum request sampai ke server) dapat membuat turn tidak pernah dibuat; UI tetap jujur (polling terbatas lalu alert + Muat ulang status; "Coba lagi" mengirim ulang ID yang sama).

### Gate B — Evaluasi AI nyata (status: **INCOMPLETE** — eval live dijalankan; human review PENDING; lihat STATUS)
Runner `evals/ta1.ts` (D-29). Primary model saja (fallback dipaksa nonaktif), semua input sintetis, tanpa Docker.
- **Kasus:** E01–E11 dari `evals/seed-cases.jsonl`. E07 = alur Guide → jawaban murid sintetis → assessment → transisi (langkah 2 atau COMPLETE). E09 dan bagian save-rule E04/E11 deterministik.
- **Pengulangan:** kasus critical 5× **seluruh alur**; non-critical 1×. Total 38 run, batas atas **86 call** (6 kasus × 5 × 2 + E07 5 × 2 tahap × 2 + 3 × 2).
- **Budget:** sebelum tiap run, cadangan worst-case run penuh (call dan biaya, 10k input + cap output konfigurasi per call (termasuk thinking; D-36)) harus muat dalam `EVAL_MAX_CALLS` dan `max_cost_usd` persetujuan. Bila tidak muat → berhenti, status **INCOMPLETE** (tidak ada run parsial).
- **Laporan** live `evals/reviews/<run>.json`, dry-run `evals/runs/<run>.json`: versi prompt/schema/knowledge, model aktual per tahap, status/kode tiap tahap (VALID/FAILED/SKIPPED), call count, token, latency (p50/p95), cek mekanis, kegagalan, `human_review: PENDING`, `gate_b: NOT_PASSED`.
- **Lembar review** live `evals/reviews/<run>-review.md`, dry-run `evals/runs/<run>-review.md`: must/must_not, 6 critical violations, rubric 0–2 (factual grounding, teaching clarity, reasoning correction, uncertainty, preference adherence). Semua kosong; reviewer dan tanggal diisi manusia.
- **Preflight sejak D-61:** `OPENAI_API_KEY` ada (nilai tidak ditampilkan), `evals/openai-approval.json` valid (scope OPENAI_SMOKE, paid, synthetic, model, reasoning low, hash manifest, `allowed_units`, `max_requests`, `max_cost_usd`, harga, worst input per request), unit terpilih ada di approval, `EVAL_MAX_CALLS` ≥ worst-case dan ≤ sisa request, reservasi biaya worst-case muat. Ledger `evals/openai-usage.jsonl` (baris request sebelum kirim) dipakai bersama runner gambar. Approval/ledger Gemini di bawah adalah arsip.
- **Preflight (Gemini, historis)** (`npm run eval:ta1:preflight`): GEMINI_API_KEY ada (nilai tidak ditampilkan), `evals/gate-b-approval.json` valid (approved_by/at, account_tier, data_terms_decision, synthetic_inputs_only, max_calls, max_cost_usd, harga per 1M token; template `evals/gate-b-approval.example.json`), `EVAL_MAX_CALLS` ≤ sisa approved calls (max_calls − ledger), fallback tidak aktif.
- **Live:** invocation cap tidak boleh melebihi ledger tersisa. Langkah berikutnya subset E02/E05, maksimum 12 call, setelah quota pulih dan preflight ready; konfigurasi/perintah lengkap di WORK-NEXT §4. Angka 86 adalah batas atas suite lengkap, bukan budget tersedia untuk invocation baru. Free tier dipacing oleh rate limiter request-level (≤5 request start per jendela 60 s, termasuk repair; D-31). 429/quota menghentikan run. `EVAL_CASES` membatasi kasus (smoke).
- **Budget total:** approval `max_calls` = total lintas run; `evals/gate-b-usage.json` mencatat tiap run live; preflight menolak `EVAL_MAX_CALLS` > sisa.
- **Status run:** COMPLETE hanya bila semua tahap provider teramati (output model valid atau invalid). Error provider/skip = gap → INCOMPLETE. `summary.coverage` = {planned, observed, missing}.

Checklist:
- [x] Runner, lembar review, preflight, regression tests, dry-run tanpa network.
- [x] Prasyarat live: key (`.env.local`), `evals/gate-b-approval.json` (free, biaya 0, 86 call, sintetis), EVAL_MAX_CALLS=86 — preflight ready 5 Okt 2026.
- [ ] Live run #1 `ta1-2026-10-05T07-59-05-943Z-live`: **INCOMPLETE — 0/43 tahap provider teramati.** 38 call: 6× 503 "high demand", 32× 429 "5 requests per minute on Free Tier"; 5 tahap E07 SKIPPED. Tidak ada output model untuk direview. Penyebab: runner tanpa pacing; sudah diperbaiki (pacing + status coverage). Tidak di-rerun otomatis.
- [ ] Smoke `ta1-2026-10-05T08-07-40-343Z-live` (E01, maks 2 call, pacing D-31): **1 call, HTTP 503 "currently experiencing high demand"** → dihentikan; E01–E11 tidak dilanjutkan.
- [ ] Smoke 3.8-flash #2: 503. Smoke kandidat 3.5-flash sebelum D-33: `incomplete`.
- [x] Smoke kandidat 3.5-flash sesudah D-33 `ta1-2026-10-06T06-05-12-863Z-live`: **VALID** (1 call, thinking low, cap 1.200, 657 in / 370 out / 186 thought tokens, 5,3 s). Smoke ≠ kualitas; fallback tetap disabled. Budget 42/86, sisa 44.
- [ ] Eval live lengkap (COMPLETE, 43/43 teramati). Run penuh `ta1-2026-10-06T07-32-35-051Z-live` (gemini-3.5-flash, thinking low, cap 1.200, RPM 5, fallback off, primary saja): **INCOMPLETE — 19/43 teramati**, 22 call, berhenti `RATE_LIMITED` (429 kuota harian 20 request/hari free tier). Laporan + lembar review: `evals/reviews/ta1-2026-10-06T07-32-35-051Z-live.json`, `-review.md`.
- [x] Eval live lengkap pada OpenAI (D-61, 12 Okt): **46/46 tahap provider teramati, VALID**, satu identitas (openai/gpt-6-luna/ta2-p4/schema 2/lessons-0.1-draft/reasoning low/cap 2400); COUNT resmi sebelum tiap generation. Laporan di STATUS; bukti Gemini di atas tidak digabung.
- [x] Koreksi E07 (prompt ta2-p6) dan slice ulang terdampak + smoke kritis: 21/21 VALID; coverage ta2-p6 lengkap berdasarkan identitas body — `docs/reviews/D61-GATE-B-EVIDENCE-INDEX.md`.
- [ ] Human review semua output (rubric + critical), hasil: "0 pelanggaran pada N runs" atau temuan. Lembar siap diisi: `docs/reviews/D61-GATE-B-HUMAN-REVIEW-SHEET.md`. AI review (bukan human): 0 critical — `docs/reviews/D61-GATE-B-TEXT-AI-REVIEW.md`.
- [ ] Fallback model: capability check + eval critical terpisah sebelum diaktifkan (tetap disabled).
Gate B lulus hanya setelah eval live COMPLETE **dan** human review selesai dengan kriteria KNOWLEDGE-AND-EVALS. Wajib sebelum pilot/mini-UAT TA3.

## 10. Review implementasi (riwayat 5 Okt 2026)
Status NOT_RUN dalam tabel ini adalah posisi pada tanggal review, bukan status saat ini. Integrasi kemudian dijalankan 6 Okt 2026 (Gate A §9 PASS; STATUS). Jangan menyalin tabel sejarah menjadi blocker terkini.
Jenis bukti: **static** = dibaca dari kode; **mock/PGlite** = dijalankan di unit tests; **integrasi** = tests/db / e2e terhadap Supabase lokal (semuanya NOT_RUN).
| Area | Temuan | Perbaikan | Bukti |
| --- | --- | --- | --- |
| Ownership per request | Semua query/RPC memakai user id dari session + filter/lock owner; route memanggil `getUser()` | — | static; SQL owner check PGlite PASS; E15 integrasi NOT_RUN |
| Akses service role | Admin client hanya di `storage/supabase.ts` (impor `next/headers` → gagal build bila dipakai client); browser roles tanpa grant | — | static; grants PGlite PASS |
| CSRF | Body diterima tanpa cek content-type; hanya Origin | Non-GET wajib `application/json` (400 MALFORMED) | static; integrasi NOT_RUN |
| Turn tertahan | Exception setelah claim (load prefs/history, state berubah sebelum claim) → 500 tetapi turn PENDING sampai lease habis | try/catch pasca-claim → finish FAILED; `checkRequest` diulang pada state saat claim | static; tests/db NOT_RUN |
| Delete saat in-flight | `finish` NOT_FOUND diabaikan → envelope "sukses" tanpa persistence | Outcome ≠ OK selalu error (NOT_FOUND) | regression test tests/db NOT_RUN |
| Query existing turn | Error diabaikan | Dilempar | static |
| Lease kedaluwarsa di UI | Turn mati tampil "Sedang diproses…" tanpa retry | GET menampilkannya FAILED retryable (claim memulihkan) | regression test tests/db NOT_RUN |
| Idempotency/replay, lease fencing, quota | Tidak ada temuan baru | — | PGlite PASS |
| Guide continuation (review e810af3) | follow_up tanpa tanda tanya menjadi pending langkah berikutnya | Wajib tepat satu pertanyaan | unit PASS |
| Klarifikasi (review e810af3) | Klarifikasi Guide/Practice/Check → NEEDS_CONTEXT tanpa pending; balasan menjadi QUESTION, tujuan hilang | Pending CLARIFICATION + effectiveAction | unit PASS; tests/db + e2e NOT_RUN |
| PENDING di UI (review e810af3) | Tidak ada refresh setelah Cancel/reload → status basi | Polling terbatas 2 s × 30, stop saat terminal/unmount | unit (`shouldPoll`) PASS; e2e NOT_RUN |
| Versi retry (review e810af3) | Retry turn lama memakai prompt/knowledge/schema baru diam-diam | VERSION_CHANGED sebelum re-claim | PGlite PASS; tests/db NOT_RUN |
| Polling saat fetch gagal (review a581eee) | `loadConv(...).catch(() => {})` tidak mengubah state → effect tidak jalan lagi → polling berhenti diam-diam | `startPolling`: error dihitung dalam batas 30, give-up tampil dengan tombol Muat ulang status, stop saat unmount | unit flow test (fake timers) PASS; e2e NOT_RUN |
| Prompt version (review a581eee) | Compiler prompt berubah di D-27 tanpa bump versi | `PROMPT_VERSION = ta1-p2`; retry turn ta1-p1 → VERSION_CHANGED | unit/PGlite PASS; tests/db NOT_RUN |
| State transitions | Tidak ada temuan baru | — | unit PASS |
| Batas repair/fallback | ≤2 call, tanpa repair setelah fallback, retry SDK off | — | unit + fetch mock PASS |

## 11. Risks, blockers, rollback
- Docker/Supabase sudah berfungsi pada Mac dan Gate A integrasi PASS. UAT terarah selesai pada cbc22ea (e2e 17/17). Layout tambahan D-39 dari screenshot owner perlu regression/browser Mac; hasil lama tidak menjadi bukti layout baru.
- Prompt `ta1-p3` (D-36) belum pernah dijalankan ke model nyata; hasil eval #1 memakai `ta1-p2`.
- Respons completed/incomplete/503/429 juga sudah diamati lewat call nyata pada D-30–D-35. Tidak semua variasi error provider diuji live; policy block masih fail-closed sebagai UNKNOWN.
- Owner menyetujui free tier untuk input sintetis pada TA1; jangan memperluas persetujuan ini ke data user atau dataset chart TA2 tanpa keputusan data terms yang sesuai.
- Network error setelah request terkirim bisa tertagih dua kali bila fallback berjalan.
- Pola penolakan additional_instruction bisa terlewat → invariant tetap di system instruction; diuji di Gate B.
- Rollback: revert branch; migration additive dan hanya di Supabase lokal.

## 12. Completion evidence
Lihat STATUS.md (commit, checks, versi, limitations). D-37: handoff berurutan WORK-NEXT, gap manual TA1-UAT, dan draft spec TA2 tersedia. Runtime TA1 tidak berubah; ta1-p3 tetap 0/43 teramati.

### D-39 — Layout chat saat pertanyaan aktif (6 Okt 2026)
Dua screenshot Safari owner menunjukkan area chat terlalu pendek saat kartu pertanyaan aktif dan composer membentuk baris fixed. Perbaikan: guide/resume masuk scroll pane, panel empat baris, bubble flex-shrink:0, input default dua baris dan alasan upload tetap accessible tanpa baris teks tambahan. Tidak mengubah state/provider/quota. Regression browser baru memeriksa Check aktif + quota error pada 1024×768, pane ≥40% panel dan tidak menyusut setelah Guide, composer/keluar/Kirim dalam viewport. Lint, typecheck, unit 90 dan build PASS di Codex. Status browser regression: NOT_RUN di lingkungan Codex (tidak tersedia Chromium/Supabase lokal); perlu run Mac. Bukti Gate A lama cbc22ea (17 e2e) tetap historis, bukan kelulusan layout baru.
