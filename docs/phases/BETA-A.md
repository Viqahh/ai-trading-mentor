# Paket A — beta undangan, kuota per akun (desain, 8 November 2026)

Status: **desain untuk review**, belum diimplementasikan. Tidak ada aktivasi biaya atau akses Production. Angka kuota adalah rancangan dari [audit peluncuran](../reviews/PUBLIC-LAUNCH-AUDIT-20261108.md) dan dikunci di approval baru hanya setelah owner memutuskan.

## Tujuan dan batas

- Maksimal **5 akun baru** + 2 akun sekarang (owner, supervisor), masing-masing dengan kuota sendiri.
- Satu plafon biaya bulanan global yang mencakup **OpenAI dan Brave**.
- Pemakaian per akun bisa diaudit, juga setelah percakapan dihapus.
- Pergantian bulan hanya memindahkan jendela hitungan; ledger historis tidak diubah atau direset.
- Jalur lama `OWNER-PRODUCTION` (D-74/D-85/D-95) tetap ada dan tidak diubah, untuk rollback.

## Temuan pemeriksaan (baca-saja)

| Area | Temuan | Dampak desain |
|---|---|---|
| Verifikasi email | Auth Production: `mailer_autoconfirm` false, `disable_signup` true (akun dibuat server lewat admin API, `email_confirm: false`), tautan kedaluwarsa 3.600 s. | Wajib verifikasi tetap. Penolakan login akun belum terverifikasi adalah perilaku Supabase, **belum diuji** di repo ini; ditambahkan sebagai tes. |
| Batas email | SMTP kustom `smtp.gmail.com`; Supabase `rate_limit_email_sent` 30/jam; aplikasi `auth` 3/jam per email, 10/10 menit per IP. Batas harian akun Gmail tidak terlihat dari sini. | Cukup untuk 5 undangan. Untuk publik perlu penyedia email transaksional; dicatat, bukan bagian paket ini. |
| Password | Aplikasi: minimal 8, huruf + angka. Supabase: minimal 6, dan menerima perubahan password dari sesi biasa (temuan C1 lama). | Tidak diubah di paket ini; menaikkan batas Supabase adalah keputusan setting Auth terpisah. |
| Isolasi akun | RLS aktif di semua tabel `public` tanpa policy, jadi peran browser tidak membaca apa pun; semua akses lewat server dengan filter `owner_id`. Reservasi menolak percakapan milik akun lain (`OWNER`); rate limit dan `mentor_usage_daily` per `user_id`. | Isolasi tetap di server; regression lintas akun ditambahkan untuk jalur baru. |
| Atribusi ledger | `mentor_ai_requests` hanya menyimpan `run_id` = id percakapan (teks, tanpa FK). Menghapus percakapan menghapus baris `mentor_conversations`, sehingga pemilik baris ledger lama tidak bisa ditelusuri lagi. | Baris baru menyimpan `owner_id` langsung. |
| Brave | Biaya pencarian hanya ada di `envelope.news.searchUsd`, tidak di ledger; `http` ledger hanya `COUNT`/`GENERATE`. | Pencarian masuk ledger sebagai `SEARCH`, dengan reservasi sebelum HTTP. |
| Batas hari | `mentor_usage_daily` memakai `current_date` (zona database, UTC). | Hari dan bulan kuota memakai UTC, konsisten dengan yang ada. |

## Rancangan

### Data (satu migration aditif)

1. `mentor_ai_requests`: kolom baru `owner_id uuid` (null untuk baris lama, wajib untuk baris baru lewat fungsi reservasi; tanpa FK ke `auth.users` agar riwayat tetap ada bila akun dihapus) dan `provider text not null default 'openai'`. Constraint `http` diperluas dengan `SEARCH`. Baris lama tidak diubah.
2. `mentor_beta_accounts`: `user_id` (PK), `status` (`active`/`paused`), `added_at`, `note`. Fungsi reservasi menolak bila akun tidak aktif. Jumlah akun aktif maksimal 7 dijaga di fungsi penambah.
3. `mentor_usage_daily`: kolom `searches`. Kuota bulanan dihitung sebagai jumlah baris harian dalam bulan itu; tidak ada kolom yang direset.
4. Scope baru `BETA` di `mentor_ai_scopes` sebagai kill switch, dengan `ends_at` opsional (null = tanpa akhir). Tidak ada aturan aktivasi + N hari.
5. `mentor_beta_state(p_user)` dan `mentor_beta_reserve(...)`: di bawah advisory lock yang sama (`mentor_ai_budget`), memeriksa kill switch, `ends_at`, status akun, consent per akun, percakapan milik akun, kuota akun (hari/bulan), biaya akun bulan ini, dan plafon global bulan ini. Biaya = `coalesce(cost_usd, reserved_usd)`: biaya kosong tetap dihitung.

Plafon global bulan berjalan = semua baris ledger dengan `at` di bulan itu (UTC), dari semua scope, termasuk OpenAI dan Brave. Jadi pemakaian `OWNER-PRODUCTION` di awal November ikut terhitung untuk November.

### Server

- Permit baru `betaLive`, dipilih bila `MENTOR_BETA_ACCESS=on`; bila tidak, alur lama tetap (`productionLive`). Bukan bagian env yang menerima daftar UUID.
- Approval baru `evals/openai-approval-beta.json`, skema `BETA` terpisah dari `OWNER_PRODUCTION`: profil model, harga, tarif COUNT 0, kuota per akun, biaya per akun, plafon global bulanan, maksimal akun 7, dan tarif Brave per pencarian.
- Brave: `braveNews` dibungkus reservasi `SEARCH` (reserved = tarif Brave) sebelum HTTP; respons sukses dicatat dengan biaya itu, kegagalan dicatat dengan biaya kosong (reservasi tetap). Cache tidak menulis baris.
- UI panel AI: sisa pertanyaan hari ini dan bulan ini milik akun itu; angka teknis di detail.
- Versi prompt per turn: `envelope.prompt_versions` berisi versi tutor, observer dan sintesis berita yang benar-benar dipakai, dan setiap `provider_calls` mencatat versinya.

### Rancangan angka (dikunci di approval setelah keputusan owner)

| Batas | Rancangan |
|---|---|
| Turn teks per akun | 20/hari, 200/bulan |
| Analisis gambar per akun | 3/hari, 30/bulan |
| Pencarian berita per akun | 5/hari |
| Biaya per akun | USD0,50/bulan |
| Plafon global (OpenAI + Brave) | USD20/bulan; log peringatan pada 50% dan 80% |
| Rate limit | Tetap seperti sekarang |

### Aktivasi bertahap

1. Migration dulu (aditif, aman untuk deploy yang sedang berjalan).
2. Kode dengan flag mati: alur lama tidak berubah.
3. Owner mendaftarkan undangan (allowlist signup), akun diverifikasi, lalu ditambahkan ke `mentor_beta_accounts` lewat langkah admin yang direview (sama seperti D-95).
4. Flag nyala bersama approval beta; owner dan supervisor ikut dipindah ke jalur beta.

## Rollback

Sesudah 11 November 11:22 UTC, scope lama sudah kedaluwarsa dan batas 21 hari sudah habis. Karena itu **mematikan flag tidak memulihkan AI**: alur lama kembali dipakai, menolak semua akun karena expiry, dan tetap fail closed. Pilihan dari yang paling ringan:

| Langkah | Efek |
|---|---|
| Jeda satu akun (`status = paused`) | Akun itu berhenti; akun lain jalan |
| Kill switch `BETA` mati | AI berhenti untuk semua akun beta; jalur lama tidak dipakai |
| Flag `MENTOR_BETA_ACCESS` mati | Kembali ke alur lama: AI mati untuk semua karena expiry |
| Rollback deployment | Sama dengan flag mati; data tambahan tetap ada dan tidak dibaca kode lama |
| Memulihkan AI di jalur lama | Butuh keputusan owner baru dan migration baru (melebihi batas 21 hari) |

Data baru tidak mengganggu kode lama: unit beta tidak berawalan `OWNER-PRODUCTION-`, sehingga `mentor_production_state` tidak menghitungnya; kolom baru boleh kosong.

## Regression yang dibutuhkan

- Akun baru mendapat kuota sendiri; habisnya kuota satu akun tidak menahan akun lain; plafon global menahan semua.
- Pencarian Brave masuk plafon global dan kuota akun; cache tidak menambah biaya; kegagalan mempertahankan reservasi.
- Pergantian bulan: jendela berganti, kuota bulan baru tersedia, ledger lama identik (hash) dan tidak berubah.
- Menghapus percakapan tidak mengurangi pemakaian akun atau plafon.
- Akun tidak aktif, tanpa consent, akun lain, kill switch, `ends_at`, maksimal 7 akun: semuanya ditolak sebelum HTTP.
- Akun belum terverifikasi tidak bisa login (Auth lokal).
- Flag mati: perilaku lama identik, termasuk penolakan setelah expiry.

## Keputusan sebelum implementasi

1. Angka di tabel rancangan (atau angka lain).
2. Plafon global bulanan dan sumber dananya; Brave tetap kredit gratis atau berbayar.
3. Owner dan supervisor ikut kuota per akun yang sama, atau mendapat batas sendiri.
4. Tanggal akhir beta (`ends_at`) atau tanpa akhir.
5. Apakah `MENTOR_SIGNUP_ALLOWLIST` tetap jadi mekanisme undangan (ya, dalam rancangan ini).

Belum termasuk: signup publik terbuka, penyedia email transaksional, setting password Supabase, dan perapian teks (Paket B).
