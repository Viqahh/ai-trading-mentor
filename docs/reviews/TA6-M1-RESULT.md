# TA6 M1 — hasil implementasi offline (16 Oktober 2026)

Offline/lokal saja: tanpa paid API/embedding, deploy, migration cloud atau aktivasi. Signup publik dan live tetap off. Prompt, model, guard, budget dan ledger historis tidak berubah. Acceptance tambahan dari [review Codex D-68](D68-CONVERSATION-LATENCY-INDEPENDENT-REVIEW-2.md) dan [review live](D68-LIVE-RESULT-INDEPENDENT-REVIEW.md) dipetakan di bawah.

## Yang diimplementasikan
| Kontrol | Mekanisme | Bukti |
| --- | --- | --- |
| Rate limit per jalur | `route(..., { rate })` → `mentor_rate_hit` (Postgres, fixed window, upsert per key = atomik). turn: user 6/menit + 60/jam, IP 20/menit, global 60/menit; upload: user 5/menit, IP 15/menit; read: user 120/menit (UI poll 2 s); write: user 30/menit; live: user 10/menit. 429 + `Retry-After`, sebelum service/claim/kuota/provider. Penolakan tetap dihitung. | unit `tests/unit/m1.test.ts`; DB `tests/db/m1.test.ts` (20 hit paralel max 6 → tepat 6 OK; jendela baru mulai nol) |
| Namespace bersama | Counter dan slot di DB yang sama untuk semua deployment Preview; tidak ada state di memori fungsi → tidak reset saat redeploy. | desain + test global (dua user) |
| Biaya limiter | Satu RPC per request; cleanup `mentor_rate_cleanup()` (>2 jam) via pg_cron tiap jam (lokal/cloud bila tersedia); kunci IP = sha256 terpotong, bukan alamat; store gagal → turn/upload/write/live **fail-closed** (429 retryable), read **fail-open** + log. | unit (fail-closed/open), DB (cleanup) |
| Sumber IP | Hanya `x-real-ip` saat `VERCEL=1` (header yang ditulis edge Vercel); di luar Vercel tidak ada header dipercaya (aturan IP dilewati). | unit (header palsu diabaikan) |
| Concurrency atomik | Trigger `mentor_turn_slot` saat turn menjadi PENDING (claim/retry/takeover): advisory xact lock project-wide lalu hitung PENDING ber-lease hidup; maks 2/user lintas percakapan, 10/project (tabel `mentor_turn_limits`). Penolakan me-rollback seluruh claim (tanpa turn, kuota, provider). Lease kedaluwarsa tidak memegang slot; COMPLETED/FAILED membebaskan. | DB: 3 claim paralel → 2 jalan + 1 RATE_LIMITED tanpa baris; lease kedaluwarsa; slot lepas setelah provider gagal; batas global lintas user |
| Ownership dua akun | B memakai gambar A di percakapan B, observation A pada konfirmasi B, retry turn A, snapshot/konten/hapus attachment A → NOT_FOUND/CONTEXT_CHANGED; 0 provider call; baris A tidak berubah; tidak ada turn B. RESOLVE lintas akun tidak bisa dibentuk: pending METADATA tersimpan di state percakapan pemilik. | DB `m1.test.ts` |
| RLS dengan JWT sah | User A dan B (sesi Supabase nyata, `getUser` = id benar) dan anon: 13 tabel × select/insert/update/delete dan 14 RPC (nama argumen asli dari migration) → **42501** semuanya. | DB `m1.test.ts` (sebelumnya: 4 tabel, error apa pun) |
| Error/log | `logError`: tanpa "Failing row contains"/`Key (...)` (isi baris), e-mail, key/token/blob; nama kelas + request_id; dipakai handler dan service. | unit |
| Audit secret bundle | `postbuild` → `scripts/check-bundle-secrets.mjs`: **nilai** env rahasia (KEY/SECRET/TOKEN/PASSWORD/SERVICE_ROLE, bukan NEXT_PUBLIC_) dicari di seluruh `.next` (tanpa mencetak nilai) + bentuk key di chunk klien. | build: 6 nilai, 1361 file, tidak ada; uji tanam nilai service role → exit 1 |

## Load test (provider tiruan, `next dev` lokal, HTTP nyata + cookie sesi)
`scripts/load-test.ts` (25 user lokal sementara, dihapus setelahnya). Laporan mentah: `evals/runs/m1-load.json` (Git-ignored).

| Skenario | Status (p50/p95) | Retry-After |
| --- | --- | --- |
| a: 10 users x 1 turn, concurrent | 200: 10 (p50 140 ms, p95 144 ms); ditolak tanpa baris turn: 0/0 | — |
| b: 1 user x 5 slow turns across conversations (slots per user = 2) | 200: 2 (p50 1600 ms, p95 1600 ms); 429: 3 (p50 101 ms, p95 101 ms); ditolak tanpa baris turn: 3/3 | 5 |
| c: 13 users x 1 slow turn (global slots = 10) | 200: 10 (p50 1656 ms, p95 1674 ms); 429: 3 (p50 151 ms, p95 160 ms); ditolak tanpa baris turn: 3/3 | 5 |
| d: 150 concurrent GET conversation, one user (read 120/min) | 200: 120 (p50 1635 ms, p95 1694 ms); 429: 30 (p50 1588 ms, p95 1667 ms) | 25 |
| d2: normal UI polling (5 GETs, 2 s apart) | 200: 5 (p50 81 ms, p95 87 ms) | — |
| e: 8 concurrent uploads, one user (upload 5/min; one draft per conversation) | 200: 5 (p50 117 ms, p95 121 ms); 429: 3 (p50 110 ms, p95 112 ms) | 15 |
| f: window edge — 6 turns before + 7 after a minute boundary (user 6/min) | 200: 4 (p50 127 ms, p95 127 ms); 429: 9 (p50 100 ms, p95 113 ms); ditolak tanpa baris turn: 9/9 | 5, 3, 60 |

Invarian: AI request baru **0**; turn diterima 26 = kuota terpakai 26; setiap penolakan turn tanpa baris turn. Skenario f: dengan 6 request bersamaan, slot per user (2) membatasi lebih dulu daripada jendela menit, jadi lonjakan 2× di batas jendela tidak terjadi untuk turn; perilaku jendela tetap sendiri dibuktikan di DB test. 150 GET bersamaan oleh satu user: p50 ±1,6 s (beban DB lokal), polling normal 2 s: p50 81 ms.

## Keterbatasan
- Load test = `next dev` lokal (provider tiruan dimatikan di build production); bukan kapasitas Vercel/Supabase cloud/OpenAI.
- Fixed window: maksimal 2× batas di sekitar pergantian jendela untuk aturan yang tidak dibatasi slot (read/upload/write).
- Lock slot project-wide (`ponytail`): serialisasi pendek per claim; ganti ke lock per user bila throughput claim menjadi masalah.
- Login/reset password dilindungi rate limit bawaan Supabase Auth; nilai di cloud belum dibaca (tidak ada akses cloud di batch ini).
- Bukan audit keamanan menyeluruh; Production/signup publik tetap di belakang release gate TA6-M1 §7 dan M2.

## Paket rilis Preview (untuk direview; belum dijalankan)
1. **Source:** commit final batch ini (D-68 ta2-p7/ta3-p12/ta3-o4 + M1).
2. **Migration cloud** `20261016000001_m1_limits.sql` (additive: 2 tabel, 3 fungsi, 1 trigger, pg_cron `mentor-rate-cleanup`), lalu verifikasi read-only: tabel/trigger ada, `mentor_turn_limits` = 2/10, job cron aktif.
3. **Deploy Preview** tanpa alias/Production; env tidak berubah (`MENTOR_PREVIEW_LIVE=off`, `MENTOR_PREVIEW_USERS={}`, tanpa `MENTOR_RATE_SCALE`); postbuild = trace + audit nilai secret dengan env Vercel.
4. **Verifikasi tanpa AI:** SSO 302; login owner; GET/POST percakapan; turn ditolak tanpa live (tanpa provider); header 429/Retry-After lewat burst GET kecil; baca nilai rate limit Supabase Auth cloud (dashboard/CLI read-only) dan catat.
5. **Rollback:** redeploy commit sebelumnya; trigger dapat dinonaktifkan (`alter table public.mentor_turns disable trigger mentor_turn_slot`); tabel additive tidak mengganggu kode lama.
6. Live/AI nyata, signup, Production, TA6 M2/M3 = keputusan terpisah.
