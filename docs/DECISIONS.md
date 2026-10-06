# Decisions and open questions
Version 0.1 · 3 Oktober 2026

## Baseline decisions
| ID | Keputusan | Alasan / kapan ditinjau |
| --- | --- | --- |
| D-01 | Tutor education, tidak personal signal/execution | Sesuai tujuan produk dan pemisahan VSignal/VMax |
| D-02 | Nama kerja AI Trading Mentor | Konsisten dengan desain; brand A/URUM belum disahkan |
| D-03 | Custom Rules = preferences terstruktur + textbox pendek | User biasa tidak perlu prompt engineering |
| D-04 | Tanpa label level wajib | Keahlian berbeda per topik |
| D-05 | Server flow + schema + provenance + evals | Prompt saja tidak memberi kendali yang cukup |
| D-06 | GeminiProvider pertama; kandidat gemini-3.8-flash | Official directory terverifikasi; benchmark/access belum |
| D-07 | Satu backend modular, host-first | Membatasi infra dan integration debt |
| D-08 | Text → historical structured → image → host multi-chart | Bisa diverifikasi per sumber, menghindari fake live UI |
| D-09 | 20 lessons + retrieval baseline | Mulai dari kualitas, bukan ratusan dokumen/vector infra |
| D-10 | No fine-tuning MVP | Belum ada failure evidence/dataset |
| D-11 | No inferred cross-chat profile MVP | Hindari overreach dan reset controls palsu |
| D-12 | Exact image prices require confirmation/verification | Observer extraction dapat salah walaupun JSON valid |

## Assumptions, bukan fakta terverifikasi
- Existing site bisa menerima module mentor; source belum dibaca.
- Trading content reviewer tersedia; identitas/review belum diperoleh.
- Source chart dapat diakses melalui adapter; screenshot tidak membuktikan.
- Gemini quota, cost budget, data terms dan latency cocok; belum diuji pada account user.
- Figma design belum diekspor menjadi source.
- Desktop-first sesuai request; fallback responsif tetap diperlukan.

## Questions untuk TA0
| Question | Dampak | Default bila belum tersedia |
| --- | --- | --- |
| Repo website dan export Figma ada di mana? | Reuse layout/component/framework | Local isolated prototype, tidak overwrite host |
| Host expose OHLC/visible range atau widget saja? | Bisa authoritative platform analysis? | Historical fixture + image, label jelas |
| Auth/session/persistence host? | Ownership dan integration | DEV Supabase terpisah |
| Siapa reviewer materi? | Curated knowledge release | Draft tidak otomatis approved |
| Budget provider dan account tier? | Quota/paid smoke | No paid usage di luar budget; local fixtures dahulu |
| Deadline/scope supervisor? | Prioritas dan jadwal | Rentang roadmap, tanpa mengarang week target |
| Brand/language resmi? | UI naming/copy | Nama kerja AI Trading Mentor, bahasa Indonesia |

Tidak perlu menunggu semua jawaban untuk audit dan local prototype spec. Tasks yang bergantung auth/data/credentials asli tetap ditandai blocked sampai tersedia. Jangan mengklaim production integration selesai.

## Official sources checked 3 Oktober 2026
- https://ai.google.dev/gemini-api/docs/models — mencantumkan gemini-3.8-flash stable; embedding-2 ditampilkan sebagai endpoint preview.
- https://ai.google.dev/gemini-api/docs/structured-output — JSON Schema support dengan application value validation.
- https://ai.google.dev/gemini-api/docs/image-understanding — input image supported.
- https://ai.google.dev/gemini-api/docs/interactions-overview — endpoint documentation tersedia; lifecycle/SDK di audit implementasi.
- https://ai.google.dev/gemini-api/docs/pricing — sumber untuk account/budget check, bukan janji free tier.

Diskusi sebelumnya bukan authority model/API. Hindari klaim endpoint embedding tanpa suffix atau tanggal GA jika belum diverifikasi.

## TA0 audit — 4 Oktober 2026
### Fakta yang ditemukan (diperiksa di mesin lokal)
| Area | Temuan |
| --- | --- |
| Folder project | `/Users/viqahhh/ai-trading-mentor` hanya berisi planning pack (README, AGENTS/CLAUDE, docs/, evals/, prompts/). Tidak ada package.json, source, lockfile, `.env` atau tests. Bukan git repository. |
| Website host A/URUM | Tidak ditemukan di folder project maupun home directory. Framework, komponen UI, auth, persistence, chart renderer dan akses OHLC/visible range host: **tidak tersedia untuk diaudit**. |
| ~/VSignal | Repo terpisah (github.com/Viqahh/VSignal): signal/research platform, `apps/web` Next 16.3.4 + React 19 + Tailwind 4 + zod 3 + Vitest + Playwright, tanpa chart library dan tanpa UI A/URUM. Sesuai PRD §2 bukan host mentor; **tidak dibaca lebih jauh, tidak diubah, datanya tidak dipakai**. Hanya dijadikan referensi konvensi tooling owner. |
| Toolchain lokal | node 22.23.2, npm 10.9.8, pnpm 11.11.0, git 2.50.1, Docker 29.4.0, gh 2.93.0. Supabase CLI global tidak ada (tersedia sebagai npm package `supabase` 2.119.0). |
| Credentials | Tidak ada GEMINI_API_KEY / Supabase env di shell. Tidak ada budget/account tier yang diberikan. |
| Figma | Hanya satu screenshot desktop. Figma connector di sesi ini belum terautentikasi; export/link belum ada. |
| Screenshot | Menampilkan label "Chart context connected", "Mentor enabled", "All systems operational" dan anotasi ①. Ini mockup visual; **tidak membuktikan** connector chart, status sistem, atau anchor anotasi bekerja. |

### Verifikasi sumber resmi (4 Oktober 2026, tanpa paid call)
- Models directory: `gemini-3.8-flash` tercantum "New Stable". Belum diuji pada account user.
- Interactions API: GA (Juni 2026), direkomendasikan untuk proyek baru; `generateContent` tetap didukung (legacy). Default `store=true` dengan retensi server 55 hari (paid) / 1 hari (free); `store=false` tersedia. Minimum `@google/genai` ≥2.3.0.
- Structured output (Interactions): `response_format` dengan `mime_type: application/json` + `schema` (subset JSON Schema: type, properties, required, additionalProperties, enum, items, min/maxItems, format date-time; schema besar/dalam bisa ditolak).
- `@google/genai` 2.27.0 (npm, 2 Okt 2026): type defs memuat `interactions.create` params `system_instruction`, `response_format`, `store`, `generation_config.max_output_tokens`, dan `abortSignal`/`timeout` di request options. Diperiksa dari `.d.ts`, belum dijalankan.
- Pricing gemini-3.8-flash: free tier ada; paid $0.75/1M input, $3.75/1M output s.d. 31 Des 2026 (naik 2× mulai 1 Jan 2027). **Konten free tier dipakai untuk meningkatkan produk Google**; paid tier tidak.
- Next.js 16.3.8: `middleware` deprecated → `proxy.ts` (Node runtime). Docs menegaskan auth harus tetap dicek di setiap handler, bukan hanya di proxy.
- Versi npm saat audit: next 16.3.8, react 19.3.0, zod 4.6.5, @supabase/supabase-js 2.117.2, @supabase/ssr 0.12.7, vitest 5.0.3, @playwright/test 1.63.0. Pin exact di TA1.

### Keputusan TA0
| ID | Keputusan | Alasan / kapan ditinjau |
| --- | --- | --- |
| D-13 | **Isolated local prototype** di folder ini (root app = root planning pack). Tidak membuat/menimpa website host, tidak menyentuh VSignal. | Host source tidak tersedia. Tinjau saat repo host diberikan (TA4): module `src/mentor/*` dipindah sebagai package/folder, bukan rewrite. |
| D-14 | Stack: Next.js 16 App Router + TypeScript strict + zod 4 (runtime schema tunggal, types diturunkan) + Tailwind 4 + Vitest + Playwright, npm. | Sesuai ARCHITECTURE; konvensi sama dengan repo owner lain sehingga mudah dirawat. |
| D-15 | Persistence + auth TA1: **Supabase lokal** (CLI via devDependency + Docker) dengan Auth email/password dev users, RLS, dan migrations additive. Hosted DEV project baru dibuat bila owner memberi akses. | "DEV Supabase terpisah" tanpa biaya/akun; ownership dan RLS bisa diuji nyata. Bukan auth host; UI tidak mengklaim integrasi. |
| D-16 | Provider: GeminiProvider via **Interactions API** (`@google/genai` pinned), `store=false`, stateless per turn (history dikirim dari DB app, bukan `previous_interaction_id`). Satu tutor call + maksimal satu repair atau satu fallback (D-24). | GA + direkomendasikan; `store=false` menghindari retensi server-side dan menjaga history milik app. Tinjau jika smoke test menunjukkan `response_format` tidak stabil → fallback `generateContent` dicatat sebagai keputusan baru, bukan diam-diam. |
| D-17 | **Tidak ada paid API di TA0/TA1.** Tests/CI/e2e memakai provider test double terinjeksi (hanya `NODE_ENV=test`). Provider eval nyata hanya manual (`npm run eval:ta1`) setelah owner memberi key + budget. Free-tier key hanya untuk prompt sintetis tanpa data user, karena konten free tier dipakai Google. | Instruksi user + temuan pricing. Pilot dengan user nyata memerlukan paid tier atau keputusan owner tertulis. |
| D-18 | Tanpa key, server mengembalikan error terkontrol `PROVIDER_UNCONFIGURED` (503) dan UI menampilkan "Mentor AI belum dikonfigurasi" — tidak ada jawaban palsu. | AGENTS: jangan klaim fitur bekerja. |
| D-19 | Draft model ditambah field `turn_intent` (ANSWER_TO_PENDING / NEW_QUESTION / OUT_OF_SCOPE / NEEDS_CLARIFICATION) dan `assessment` (CORRECT / PARTIAL / INCORRECT / null). Backend tetap pemilik transition dan menolak kombinasi yang tidak valid untuk state. | Menghindari classifier call terpisah (budget ≤2 call). Model hanya mengusulkan; backend memvalidasi allowlist per state dan menulis transition. Diselaraskan di DATA-CONTRACTS §4, MENTOR-CONTRACT, ARCHITECTURE (TA0-review). |
| D-20 | Error code tambahan: `PROVIDER_UNCONFIGURED` (503), `PREFERENCES_UNSUPPORTED` (422 — additional_instruction meminta override invariant), `FEATURE_UNAVAILABLE` (422 — attachment/compare sebelum fasenya). | Error contract perlu kode jujur untuk kondisi TA1. Diselaraskan di DATA-CONTRACTS §6 dengan HTTP/retryable per code (TA0-review). |
| D-21 | Knowledge TA1: 20 lesson dibuat berstatus **draft**. Retrieval hanya memakai `approved`; selama 0 approved, jawaban berlabel "penjelasan umum" tanpa citation kurikulum. Retrieval diuji dengan fixture approved di tests. | Reviewer belum ada; jangan mengklaim curated tutor. |
| D-22 | UI TA1: panel mentor sesuai screenshot; area chart = empty state "Chart belum terhubung · tersedia di TA2". Tab chart, Pin, Compare, Upload image dinonaktifkan dengan alasan. "All systems operational", Learning hub dan "Mentor enabled" tidak ditampilkan. | Figma bukan bukti fitur; PRD §7 dan UX-SPEC. |
| D-23 | TA1 punya dua gate: **A engineering** (mock/test double, wajib) dan **B evaluasi AI nyata** (NOT_RUN sampai key+budget). Mock tests tidak dipakai sebagai bukti kualitas mentor. | Mencegah klaim kualitas dari test double; Gate B wajib sebelum pilot/mini-UAT. |
| D-24 | GeminiProvider tunggal dengan `primary_model` + `fallback_model` configurable; fallback disabled default, aktif hanya setelah capability check + eval slice critical tercatat. Hanya untuk error sementara eligible (fail-closed), maksimal 1, berbagi batas ≤2 call/attempt, deadline 30s dan token caps dengan repair; retry SDK dimatikan. Input beku, schema dan validator identik. Tambah code `PROVIDER_UNAVAILABLE` (502). | Ketahanan terhadap gangguan provider sementara tanpa menghindari policy/billing/auth dan tanpa percobaan tersembunyi. Temuan: `@google/genai` 2.27.0 `.d.ts` — `retryOptions.attempts` default 5 dan `maxRetries` per request, jadi retry harus dimatikan eksplisit. Nama fallback model ditetapkan nanti dengan bukti eval. |
| D-25 | Koreksi TA1 sebelum implementasi: (1) **backend-only writes** — tabel/RPC tanpa grant untuk anon/authenticated (RLS tanpa policy sebagai lapisan kedua), server memverifikasi session lalu memakai service role dengan owner id eksplisit; menggantikan rencana TA0 "session client user, bukan service role". (2) Maksimal satu turn PENDING per conversation (unique partial index) + lease 45 s + attempt_token; finish hanya oleh pemegang token; tidak ada transaksi selama provider call. (3) Turn existing di-resolve setelah ownership dan sebelum cek revision; replay tanpa provider/quota; payload beda → IDEMPOTENCY_CONFLICT; retry hanya bila retryable, attempt < 2, tidak stale, dengan input terikat. (4) Model tidak mengirim `mode`; backend menentukan mode akhir dari action + intent tervalidasi; ASK + NEW_QUESTION saat guide → QUESTION dengan pending disuspend, action RESUME_GUIDE melanjutkan. (5) Primary timeout 20 s di dalam deadline attempt 30 s; call kedua hanya bila sisa ≥ 8 s; ≤2 call; retry SDK dimatikan dan dibuktikan dengan hitungan HTTP request. (6) Revision 0 = default diterima; lessons tetap draft; Cancel di UI = berhenti menunggu, proses server tetap selesai dan dapat diambil lewat refresh/replay. Kode error baru: TURN_ACTIVE, IDEMPOTENCY_CONFLICT, plus MALFORMED/UNAUTHENTICATED/FORBIDDEN/NOT_FOUND/INVALID_INPUT/INTERNAL. | Review user 5 Okt 2026: mencegah client menulis state/quota, race antar turn, worker lama menimpa attempt baru, dan retry yang mengubah input. |
| D-26 | Deviasi implementasi TA1: CSS biasa tanpa Tailwind; pipeline di `service.ts` tanpa repo layer; satu tabel preference revisions; `MENTOR_API_MODE` dihapus; `scripts/eval-ta1.ts` dan flag `MENTOR_MODES_DISABLED` ditunda; e2e memakai `next dev` + `MENTOR_TEST_PROVIDER=1` (bukan NODE_ENV=test) dengan badge UI; PGlite (devDependency) menjalankan migration SQL di unit tests tanpa Docker. | Lebih sedikit dependency/file; eval tanpa key tidak berguna. PGlite memberi bukti SQL saat Docker tidak tersedia, bukan pengganti tests/db terhadap Supabase. |
| D-27 | Perbaikan review e810af3: (1) follow_up Guide non-null wajib tepat satu pertanyaan sebelum menjadi pending langkah berikutnya; (2) klarifikasi Guide/Practice/Check disimpan sebagai pending `kind: CLARIFICATION` (NEEDS_CONTEXT, step 0) dan balasan ASK diperlakukan sebagai action asal (`effectiveAction`) — tidak dinilai untuk Guide/Practice; klarifikasi tidak pernah disuspend; (3) UI melakukan refresh terbatas (2 s × maks 30) selama ada turn PENDING, berhenti saat terminal/unmount; (4) retry dengan prompt/knowledge/schema version berbeda ditolak (`VERSION_CHANGED` → 409 STATE_CONFLICT non-retryable) sebelum re-claim, via migration additive `20261005000001`. | Mencegah langkah tanpa pertanyaan, hilangnya tujuan mode setelah klarifikasi, UI macet pada PENDING, dan retry yang diam-diam memakai versi baru. |
| D-28 | Review a581eee: polling PENDING dipindah ke `startPolling` (fetch gagal sementara dihitung dalam batas 30 × 2 s yang sama; setelah batas tampil alert + tombol Muat ulang status; stop saat unmount/terminal). `PROMPT_VERSION` naik ke `ta1-p2` karena compiler prompt berubah di D-27; turn gagal `ta1-p1` tidak di-retry dengan prompt baru (VERSION_CHANGED). | Polling tidak boleh berhenti diam-diam; versi prompt harus mencerminkan perubahan compiler agar retry/eval terikat ke prompt yang benar. |
| D-29 | Persiapan Gate B TA1: runner E01–E11 dengan E07 multi-tahap (Guide → jawaban sintetis → assessment → transisi), 5× seluruh alur untuk kasus critical, primary model saja (fallback dipaksa off), input sintetis. Batas penuh 86 call. Budget call + biaya dicadangkan per run (worst case) sehingga habis = INCOMPLETE tanpa run parsial. Persetujuan live = file `evals/gate-b-approval.json` yang diisi owner (tier, data terms, budget, harga); agent tidak mengisinya. Lembar review manusia dibuat kosong (rubric, critical, reviewer). | Gate B harus terukur dan dibatasi biaya, tanpa klaim kualitas dari cek mekanis atau penilaian fiktif. |
| D-30 | Schema approval Gate B dibedakan per tier: `free` menerima `max_cost_usd` dan harga per 1M token = 0 (batas call tetap wajib); `paid` tetap wajib positif. Owner menyetujui free tier dengan input sintetis saja dan memahami konten free tier dapat dipakai Google (sesuai D-17). | Free tier tidak menimbulkan biaya; biaya 0 tidak boleh menghentikan run, sedangkan batas 86 call tetap mengikat. Amend setelah live pertama: status run COMPLETE hanya bila semua tahap provider menghasilkan output model (valid atau invalid); error provider (503/429/timeout) = gap coverage → INCOMPLETE. Free tier dipacing (bukan retry): jarak awal tahap provider = 60 s / RPM × 2 call (5 RPM teramati → 24 s); override `EVAL_RPM`. |
| D-31 | Pacing eval diganti rate limiter sliding-window di level request (maks RPM request start dalam setiap [t, t+60 s), termasuk repair). Sebelum tiap tahap runner menunggu 2 slot (primary + repair) di luar deadline attempt; tunggu di dalam attempt dipotong dari timeout, dan request tidak dikirim bila melewati deadline. 429/quota menghentikan seluruh run. Approval `max_calls` = total lintas run; ledger `evals/gate-b-usage.json` mencatat pemakaian dan preflight menolak EVAL_MAX_CALLS > sisa. | Review 1e1d92e: jarak 24 s antar tahap masih bisa menghasilkan 6 request/60 s (primary+repair). Budget owner 86 total, bukan per run. |
| D-32 | Kandidat cadangan `gemini-3.5-flash` diuji satu smoke E01 (override hanya untuk proses itu; default primary tetap `gemini-3.8-flash`, fallback tetap disabled, prompt ta1-p2/schema/validator/store=false/limiter/retry SDK off tidak berubah). Hasil: 1 call, HTTP berhasil tetapi Interaction `status: incomplete` tanpa `output_text` → FAILED (UNKNOWN → PROVIDER_UNAVAILABLE, tanpa repair). Kandidat **tidak** diaktifkan dan belum lolos capability check. Hipotesis (belum diverifikasi): `max_output_tokens` 1.200 habis sebelum output (mis. thinking tokens); provider belum mencatat usage/alasan pada status non-completed. | Smoke gagal bukan bukti model tidak cocok, dan smoke berhasil pun tidak cukup untuk mengaktifkan fallback (§5.6 butuh capability check + eval critical). |
| D-33 | Integrasi Gemini diperbaiki per docs resmi (thinking, Interactions API, dicek 6 Okt 2026): `generation_config.thinking_level="low"` eksplisit untuk gemini-3.5-flash dan gemini-3.8-flash (default mereka medium; `max_output_tokens` mencakup thinking + jawaban), cap tetap 1.200. Respons `incomplete` (dan `budget_exceeded` yang deprecated) = kelas `INCOMPLETE`, dibedakan dari HTTP 503, fail-closed (OUTPUT_INVALID non-retryable, tanpa repair/fallback/continuation, tanpa output parsial). Diagnostik per call disimpan sukses/gagal: model, interaction_status, http_status, error_codes, input/output/thought tokens, output_present, continuation_token_present (null = tidak dilaporkan; nilai token, thought, prompt, key, headers tidak dicatat). Thought tokens dihitung sebagai output untuk biaya. Request memakai tipe SDK 2.27.0 tanpa `as never`; opsi yang dipakai SDK untuk interactions: `retries: {strategy: none}`, `timeout_ms`, `fetch_options.signal` (opsi `maxRetries`/`retryOptions` lama dihapus). | Smoke 3.5-flash sebelumnya `incomplete` tanpa diagnostik: cap 1.200 dengan thinking default medium; adapter membuang usage. Smoke sesudah perbaikan VALID. |
| D-34 | Perbaikan dari integrasi nyata (Supabase lokal + browser), Gate A: (1) `[auth.email] enable_signup=true` — nilai false mematikan provider email sehingga login gagal; signup publik tetap mati via `[auth] enable_signup=false` (terverifikasi 422 signup_disabled). (2) Cek origin membandingkan host Origin dengan header Host (req.url bisa ternormalisasi ke host lain di dev → semua mutasi 403). (3) Body JSON dibaca sebelum await lain agar Cancel setelah request terkirim tidak menghilangkan turn. (4) Aksi/Kirim nonaktif sampai conversation+preferences siap (klik awal sebelumnya hilang diam-diam). (5) Drawer: baris konfirmasi vs aksi diberi key berbeda — React memakai ulang tombol "Lanjut edit" sebagai submit sehingga klik menyimpan preferensi. (6) Setelah Cancel, polling berlanjut sampai turn yang dibatalkan terminal (turn bisa belum ada saat reload pertama); notice cancel hilang saat terminal. (7) Effect scroll tidak lagi mengembalikan Promise dari `scrollIntoView`. | Ditemukan oleh test:db/e2e/browser; tidak terlihat oleh unit/PGlite. |

### Dependencies belum tersedia (status per 4 Okt 2026)
| Dependency | Blok fase | Default sementara |
| --- | --- | --- |
| Repo/source website host + auth/session host | TA4 | D-13 prototype lokal |
| Chart host: OHLC/visible range vs widget saja | TA2 (fixture), TA4 (host) | Fixture historis berlabel di TA2 |
| Figma file/export (tokens, settings/drawer variants) | Pixel fidelity | Tokens UX-SPEC + screenshot |
| GEMINI_API_KEY, account tier, hard spend budget | Provider smoke/eval TA1 | Test double; error PROVIDER_UNCONFIGURED |
| Persetujuan data terms untuk input user (free vs paid) | Pilot user nyata | Hanya data sintetis |
| Reviewer materi trading | Label "curated" | 20 draft, tidak approved |
| Hosted Supabase DEV project | Shared demo/pilot | Supabase lokal |
| Otorisasi git init/commit/branch | Commit TA1 | Ditanyakan pada prompt TA1 |
| Deadline supervisor | Prioritas | Rentang ROADMAP |

## Change log
2026-10-04 | D-13–D-22 | TA0 audit: host source absent, official docs rechecked, Interactions GA + store default, free-tier data usage | prototype lokal, Supabase lokal, no paid API, contract extensions | DATA-CONTRACTS §4/§6 (align di TA1), phases/TA1.md, STATUS.md | Claude (TA0)
2026-10-04 | D-19, D-20, D-23 | TA0-review: kontrak utama belum memuat turn_intent/assessment/error codes baru | DATA-CONTRACTS §4 (draft fields, envelope state/state_version), §6 (tabel code/HTTP/retryable + 503); MENTOR-CONTRACT (wewenang backend atas transition); ARCHITECTURE pipeline step 2; TA1 §5.2 allowlist, §9 Gate A/B | DATA-CONTRACTS, MENTOR-CONTRACT, ARCHITECTURE, phases/TA1.md, STATUS.md | Claude (TA0-review)
2026-10-04 | D-24 | Requirement fallback model; SDK retry default aktif (d.ts 2.27.0) | Primary/fallback config, eligibility fail-closed, shared call/deadline/token budget, SDK retry off, PROVIDER_UNAVAILABLE, log model_used/fallback_reason, mock tests fallback | ARCHITECTURE (model/budget), DATA-CONTRACTS §6, phases/TA1.md §5.4–5.6/§8.1/§9/§10, STATUS.md | Claude (TA0-review)
2026-10-05 | D-25, D-26 | Review koreksi TA1 + implementasi; Docker Desktop tidak start | Backend-only access, satu turn aktif + lease/token, urutan resolve turn, mode akhir oleh backend, RESUME_GUIDE, primary timeout, revision 0, Cancel semantics, kode error baru, deviasi implementasi | DATA-CONTRACTS §4–§7, MENTOR-CONTRACT, ARCHITECTURE, phases/TA1.md, STATUS.md | Claude (TA1) |
2026-10-05 | D-26 (amend) | Review TA1 + runner eval | Runner E01–E11 dibuat sebagai `evals/ta1.ts` + entry vitest (`npm run eval:ta1`, dry-run default, live dibatasi EVAL_MAX_CALLS); src memakai import tanpa ekstensi sehingga tidak bisa dijalankan `node` langsung, dan tidak menambah dependency runner. Perbaikan review: JSON-only mutasi, pasca-claim selalu finish, finish NOT_FOUND = error, expired PENDING tampil retryable | phases/TA1.md §7/§8/§10, STATUS.md | Claude (TA1) |
2026-10-05 | D-27 | Review e810af3 | Guide follow-up 1 pertanyaan, klarifikasi mempertahankan mode, polling PENDING terbatas, retry ditolak bila versi berubah | MENTOR-CONTRACT, DATA-CONTRACTS §5, phases/TA1.md, README, STATUS | Claude (TA1) |
2026-10-05 | D-28 | Review a581eee | startPolling dengan error dalam batas + kontrol muat ulang; PROMPT_VERSION ta1-p2 | phases/TA1.md §6/§9/§10, STATUS | Claude (TA1) |
2026-10-05 | D-29 | Persiapan Gate B | Runner multi-tahap, review sheet, preflight, budget call+biaya; live NOT_RUN (key, approval, EVAL_MAX_CALLS belum ada) | phases/TA1.md §8/§9, README, STATUS | Claude (TA1) |
2026-10-05 | D-30 | Owner mengisi approval free tier (biaya/harga 0, 86 call, sintetis) | Approval schema per tier; eval live dijalankan sekali (ta1-2026-10-05T07-59-05-943Z-live): 0/43 tahap teramati (6× 503 high demand, 32× 429 free tier 5 RPM); status lama salah tertulis COMPLETE → logika coverage + pacing diperbaiki; tidak di-rerun | evals/ta1.ts, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-05 | D-31 | Review 1e1d92e + smoke | Rate limiter per request, stop on 429, ledger budget total; smoke `ta1-2026-10-05T08-07-40-343Z-live` 1 call → HTTP 503 high demand → dihentikan | evals/ta1.ts, evals/gate-b-usage.json, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-06 | D-32 | Smoke kandidat gemini-3.5-flash `ta1-2026-10-06T05-55-36-166Z-live` | 1 call, Interaction status incomplete → FAILED; tidak diaktifkan; ledger 41/86 | evals/gate-b-usage.json, STATUS | Claude (TA1) |
2026-10-06 | D-33 | Docs thinking/Interactions + smoke `ta1-2026-10-06T06-05-12-863Z-live` | thinking_level low, diagnostik, INCOMPLETE class, tipe SDK; smoke 3.5-flash VALID (1 call, 657 in / 370 out / 186 thought tokens, 5,3 s); ledger 42/86 | src/mentor/providers/gemini.ts, core/generate.ts, evals/ta1.ts, phases/TA1.md §5.6, STATUS | Claude (TA1) |
2026-10-06 | D-34 | test:db/e2e/browser terhadap Supabase lokal | 7 perbaikan integrasi; Gate A PASS | supabase/config.toml, handler.ts, MentorApp.tsx, RulesDrawer.tsx, poll.ts, e2e, phases/TA1.md §9, STATUS | Claude (TA1) |

## Change log format
Tanggal | decision ID | fakta/benchmark baru | perubahan | affected docs/tests | owner.
Jangan menghapus alasan keputusan lama; tandai superseded ketika diganti.
