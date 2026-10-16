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
| Error/log | **Koreksi F2:** `logError` hanya mencatat allowlist: `event`, `request_id`, `op` (label server: route/turn/rate_limit), `error_class` (nama kelas dikenal, selain itu `Other`), `sqlstate` (5 karakter tervalidasi). Tidak ada message/detail/body/prompt. | unit (error Postgres 22P02 asli dengan nilai pendek, multiline/nested, nama/kode palsu) |
| Audit secret bundle | `postbuild` → `scripts/check-bundle-secrets.mjs`: **nilai** env rahasia (KEY/SECRET/TOKEN/PASSWORD/SERVICE_ROLE, bukan NEXT_PUBLIC_) dicari di seluruh `.next` (tanpa mencetak nilai) + bentuk key di chunk klien. | build: 6 nilai, 1361 file, tidak ada; uji tanam nilai service role → exit 1 |

## Koreksi review Codex 9095e42 (17 Oktober 2026)
- **F1 (P1):** migration additive baru `20261017000001_m1_rate_gate.sql` (migration M1 lama tidak diedit). `mentor_rate_hit` mengevaluasi rule berurutan sempit → luas sebagai gate: rule pertama yang penuh menolak dan tetap dihitung di scope-nya; kenaikan rule yang lebih sempit untuk request itu dibatalkan; rule yang lebih luas tidak disentuh. Lock baris per key dalam urutan sama oleh setiap pemanggil, dipegang sampai akhir transaksi RPC → batas paralel tetap. Regression DB: penyerang A (IP X) 60 request → 6 OK/54 ditolak, counter global dan IP hanya +6, akun B (IP lain) dan akun C (IP X) tetap lolos; 30 paralel → tepat 6; batas jam/IP/global tetap menolak ketika scope itu penuh dan scope lebih sempit di-undo. Ketiganya gagal pada fungsi 9095e42 (dipasang sementara di DB lokal) dan lolos pada fungsi baru.
- **F2 (P2):** lihat baris Error/log. Regression gagal pada 9095e42 (field `detail` memuat `PRIVATE_LESSON_731`).
- **F3 (P2):** `rateScale()` — pengali hanya bila `MENTOR_TEST_PROVIDER=1` dan bukan production, nilai finite > 0; selain itu 1. Regression: production + test provider off + skala 1000/Infinity → batas turn tetap 6/60/60 (gagal pada 9095e42: 6000). Server E2E lokal tetap boleh memakai skala.
- **Rollback** diperjelas di paket rilis (trigger database tidak ikut ter-rollback oleh kode).

## Load test (provider tiruan, `next dev` lokal, HTTP nyata + cookie sesi)
`scripts/load-test.ts` (25 user lokal sementara, dihapus setelahnya). Laporan mentah: `evals/runs/m1-load.json` (Git-ignored).

| Skenario | Status (p50/p95) | Retry-After |
| --- | --- | --- |
| a: 10 users x 1 turn, concurrent | 200: 10 (p50 138 ms, p95 143 ms); ditolak tanpa baris turn: 0/0 | — |
| b: 1 user x 5 slow turns across conversations (slots per user = 2) | 200: 2 (p50 1614 ms, p95 1614 ms); 429: 3 (p50 101 ms, p95 102 ms); ditolak tanpa baris turn: 3/3 | 5 |
| c: 13 users x 1 slow turn (global slots = 10) | 200: 10 (p50 1665 ms, p95 1672 ms); 429: 3 (p50 156 ms, p95 158 ms); ditolak tanpa baris turn: 3/3 | 5 |
| d: 150 concurrent GET conversation, one user (read 120/min) | 200: 120 (p50 1576 ms, p95 1628 ms); 429: 30 (p50 1532 ms, p95 1605 ms) | 54 |
| d2: normal UI polling (5 GETs, 2 s apart) | 200: 5 (p50 81 ms, p95 82 ms) | — |
| e: 8 concurrent uploads, one user (upload 5/min; one draft per conversation) | 200: 5 (p50 108 ms, p95 114 ms); 429: 3 (p50 105 ms, p95 105 ms) | 44 |
| g: attacker 20 sequential turns, then an unrelated user (review F1) | 200: 6 (p50 80 ms, p95 82 ms); 429: 15 (p50 60 ms, p95 61 ms); ditolak tanpa baris turn: 15/15; penyerang lolos 5, korban 200, counter global +6 (jendela sama: True) | 43, 42, 41 |
| f: window edge — 6 turns before + 7 after a minute boundary (user 6/min) | 200: 7 (p50 105 ms, p95 112 ms); 429: 6 (p50 92 ms, p95 103 ms); ditolak tanpa baris turn: 6/6 | 3, 5, 60 |

Invarian (run final 17 Okt, source koreksi): AI request baru **0**; turn diterima 35 = kuota terpakai 35; setiap penolakan turn tanpa baris turn. Skenario g (F1): penyerang lolos 5 (satu sudah terpakai di skenario a pada menit yang sama) dan 15 ditolak; counter global naik **6** = yang diterima (5 + korban), bukan 21; korban 200. IP tidak dipercaya di lokal, jadi interaksi IP dibuktikan di DB test. Skenario f: slot per user (2) membatasi lebih dulu daripada jendela menit.

## Keterbatasan
- Load test = `next dev` lokal (provider tiruan dimatikan di build production); bukan kapasitas Vercel/Supabase cloud/OpenAI.
- Fixed window: maksimal 2× batas di sekitar pergantian jendela untuk aturan yang tidak dibatasi slot (read/upload/write).
- Lock slot project-wide (`ponytail`): serialisasi pendek per claim; ganti ke lock per user bila throughput claim menjadi masalah.
- Login/reset password dilindungi rate limit bawaan Supabase Auth; nilai di cloud belum dibaca (tidak ada akses cloud di batch ini).
- Bukan audit keamanan menyeluruh; Production/signup publik tetap di belakang release gate TA6-M1 §7 dan M2.

## Paket rilis Preview (untuk direview; belum dijalankan)
1. **Source:** commit final batch ini (D-68 ta2-p7/ta3-p12/ta3-o4 + M1).
2. **Migration cloud**, berurutan: `20261016000001_m1_limits.sql` (additive: 2 tabel, 3 fungsi, 1 trigger, pg_cron `mentor-rate-cleanup`) lalu `20261017000001_m1_rate_gate.sql` (mengganti body `mentor_rate_hit`, signature sama). Verifikasi read-only: tabel/trigger ada, `mentor_turn_limits` = 2/10, job cron aktif, body `mentor_rate_hit` = source (md5).
3. **Deploy Preview** tanpa alias/Production; env tidak berubah (`MENTOR_PREVIEW_LIVE=off`, `MENTOR_PREVIEW_USERS={}`, tanpa `MENTOR_RATE_SCALE`); postbuild = trace + audit nilai secret dengan env Vercel.
4. **Verifikasi tanpa AI:** SSO 302; login owner; GET/POST percakapan; turn ditolak tanpa live (tanpa provider); header 429/Retry-After lewat burst GET kecil; baca nilai rate limit Supabase Auth cloud (dashboard/CLI read-only) dan catat.
5. **Rollback (live tetap off sepanjang langkah ini):**
   - **Rollback kode tidak menghapus trigger database.** Kode sebelum M1 tidak memetakan exception `MENTOR_SLOT_USER/GLOBAL` menjadi `RATE_LIMITED`; dengan trigger aktif, claim yang ditolak slot akan tampil sebagai error server 500 (tetap tanpa turn/kuota/provider, karena claim di-rollback).
   - Urutan bila kembali ke kode pra-M1: (1) `alter table public.mentor_turns disable trigger mentor_turn_slot;` (2) redeploy commit sebelumnya; (3) verifikasi: GET/POST percakapan normal, tidak ada 500 pada claim, `select tgenabled from pg_trigger where tgname = 'mentor_turn_slot'` = `D`.
   - Menonaktifkan trigger saja (kode M1 tetap) hanya mencabut slot concurrency; **limiter HTTP tetap aktif** karena berada di handler. Untuk mencabut limiter, perlu rollback kode.
   - Tabel `mentor_rate_counters`/`mentor_turn_limits` dan fungsi rate tidak dipakai kode lama dan boleh tetap ada; job cron `mentor-rate-cleanup` aman dibiarkan (hanya menghapus counter lama).
6. Live/AI nyata, signup, Production, TA6 M2/M3 = keputusan terpisah.

## Rilis Preview (17 Oktober 2026) — keputusan owner atas review final Codex
Status review: **F1–F3 CLOSED offline pada ab9761d** ([review-2](TA6-M1-INDEPENDENT-REVIEW-2.md), 31 pemeriksaan independen). Audit D-68 termasuk ZIP Q01/Q07: **ACCEPT WITH LIMITATIONS** (14 unit terpilih; catatan OCR/kualitas dan sampel tetap).

| Langkah | Hasil |
| --- | --- |
| Target | Supabase `nsjyakdlrlmhcoliqddo` ("AI-Trading-Mentor-Preview", linked); Vercel `ai-trading-mentor-preview` (`prj_ypcJsNwf…`) |
| Pra-cek | Semua scope AI `enabled=false` (CLOUD-PREVIEW, OWNER-TRIAL, PILOT-T1..T3); env Preview tanpa `MENTOR_RATE_SCALE`; `MENTOR_PREVIEW_LIVE=off` dan `MENTOR_PREVIEW_USERS={}` diset 16 Okt (nilai Secret tidak dapat dibaca ulang lewat CLI) |
| Checkpoint | lokal = cloud = **624 HTTP / USD1.4985133**; request AI terakhir 16 Okt 12:13 UTC |
| Dry-run | hanya `20261016000001_m1_limits.sql` → `20261017000001_m1_rate_gate.sql` |
| Migration | `supabase db push --linked` (additive, tanpa reset): keduanya diterapkan berurutan |
| Verifikasi DB (read-only) | md5 body `mentor_rate_hit` = source gate (`eda9c772…`), `mentor_turn_slot` `b34274b6…`, `mentor_rate_cleanup` `ec42b88c…`; execute hanya service_role (anon/authenticated false); RLS on + tanpa privilege anon/authenticated pada `mentor_rate_counters`/`mentor_turn_limits`; trigger `mentor_turn_slot` aktif (`O`); `mentor_turn_limits` 2/10; cron `mentor-rate-cleanup` `43 * * * *` aktif (+ `mentor-expire-attachments`) |
| Deploy | `dpl_7qoif8EoSA5YkddJnNdyLHJR66ka` dari ab9761d — https://ai-trading-mentor-preview-k3zu9qvpt-viqahhs-projects.vercel.app — target preview, Ready, tanpa alias |
| Build | 5 trace lengkap; audit nilai secret dengan env Vercel: 7 nilai, 517 file, tidak ditemukan; log build tanpa `fixtures/real`/`evals/private`/`.scratch` |
| Akses | tanpa sesi: halaman dan API → 302 SSO Vercel |
| Supabase Auth cloud | `config diff` (read-only) tanpa perbedaan scope auth terhadap `supabase/config.toml`: rate limit email 2/jam, SMS 30/jam, anonymous 30/jam, token refresh 150/5 mnt/IP, sign-in/sign-up 30/5 mnt/IP, token verification 30/5 mnt/IP, web3 30; `/auth/v1/settings`: `disable_signup: true`, anonymous off. Password minimum 6 (naikkan di M2 sebelum signup). |
| Verifikasi dengan sesi owner (browser bawaan; owner login sendiri, tanpa admin API/password lewat chat) | Turn "Apa itu support?" → **503** "Mentor AI nyata belum aktif…" (live off), tanpa baris turn. Burst 140 GET `/api/mentor/live` mulai 18:16:00 UTC dalam satu jendela: **120 × 200, 20 × 429** `RATE_LIMITED`, retryable, `Retry-After` 22→18 s. Percobaan pertama (125 berurutan, 44 s) terbelah dua jendela (98 + 28) sehingga tanpa 429 — perilaku fixed window. Counter IP tercatat (IP Vercel `x-real-ip` dipercaya). |
| Pemulihan UI | Reload saat dibatasi: halaman tampil normal + pesan "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." (tanpa crash). Reload setelah jendela habis (18:17:09): preferences dan percakapan 200, tanpa pesan error. |
| Pembersihan + ledger | 11 baris counter uji dihapus (tabel kosong). AI request tetap **624**, committed **USD1.4985133**; tidak ada turn PENDING; scope tetap off. |

**Status:** rilis Preview M1 selesai dengan live OFF. Rollback siap (bagian Paket rilis §5). AI, signup publik, Production, TA6 M2/M3 belum aktif.
