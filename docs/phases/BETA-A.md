# Paket A — beta undangan, kuota per akun (desain revisi 1, 8 November 2026)

Status: **diimplementasikan, flag mati** (lihat bagian Implementasi di akhir). Desain revisi 1 di bawah tetap berlaku kecuali dikoreksi di bagian itu.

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

### 1. Plafon global untuk semua jalur pengeluaran

Plafon diperiksa di database, bukan di permit, sehingga kode lama yang memanggil RPC lama juga terikat.

- Tabel `mentor_spend_ceiling` (satu baris: `month_cap_usd`, `enabled`). Baris dibuat bersama aktivasi beta. Bila baris ada dan `enabled`, setiap reservasi di bawah advisory lock `mentor_ai_budget` menolak dengan `CEILING` bila biaya bulan berjalan (UTC) + kebutuhan reservasi melebihi plafon. Biaya bulan berjalan = `sum(coalesce(cost_usd, reserved_usd))` semua baris ledger bulan itu, semua scope dan provider; biaya kosong tetap dihitung.
- Fungsi penjaga yang sama dipanggil oleh **setiap** fungsi yang menulis reservasi di database Production: `mentor_beta_reserve` (baru), `mentor_production_reserve` (jalur lama, kedua overload) dan `mentor_ai_reserve` (scope lama). Bila baris plafon tidak ada, fungsi lama berperilaku persis seperti sekarang. `mentor_beta_reserve` menolak bila baris plafon tidak ada (fail closed).
- Jalur yang menulis baris tanpa reservasi (`mentor_ai_import`, impor ledger lama oleh admin) tidak ditolak, tetapi barisnya ikut terhitung di bulan itu.

| Jalur | Saat beta aktif | Terikat plafon |
|---|---|---|
| Beta (`betaLive`): COUNT, GENERATE, SEARCH | Satu-satunya permit di deployment Production saat `MENTOR_BETA_ACCESS=on` | Ya, lewat `mentor_beta_reserve` |
| Lama (`productionLive`, `OWNER-PRODUCTION`) | Tidak dipilih saat flag nyala; dipakai lagi bila flag mati atau rollback | Ya, lewat penjaga di `mentor_production_reserve` |
| Brave pada jalur lama | Tidak tercatat di ledger, sehingga tidak bisa ditahan database | Tidak. Mitigasi: jalur lama sudah kedaluwarsa, dan permit diminta (`service.ts`, `deps.live.provider`) sebelum pencarian berita, jadi turn ditolak sebelum Brave dipanggil. Bila jalur lama dihidupkan lagi, runbook mematikan `MENTOR_NEWS_SEARCH_ENABLED` atau menerima celah ini secara eksplisit |
| Scope lama `mentor_ai_reserve` | Tidak dipakai di Production saat ini | Ya, lewat penjaga |
| Preview, lokal, eval | Ledger terpisah (proyek Supabase lain atau file lokal) | Tidak terlihat dari database Production; aturan operasional: tidak memakai key Production di luar Production selama beta. Kesamaan key antar environment belum diverifikasi |

### 2. Kuota sebagai aksi pengguna

Satu **aksi** = satu permintaan pengguna yang diterima server: satu turn (teks, chart, Practice, Guide), satu analisis gambar, atau satu pencarian berita baru. Observer, tutor, repair, dan COUNT di dalam aksi itu tidak menambah kuota aksi, tetapi setiap panggilan tetap punya baris ledger dan biayanya tetap dihitung untuk biaya akun dan plafon.

| Jenis aksi | Contoh | Kuota yang dipakai |
|---|---|---|
| `TEXT` | Pertanyaan konsep, Practice, chart historis | Teks |
| `IMAGE` | Analisis gambar baru (observer + tutor, termasuk repair) | Gambar saja, bukan teks juga |
| `SEARCH` | Pencarian Brave baru dalam turn berita | Pencarian, di samping aksi teks/gambar turn itu; hasil cache tidak memakai kuota pencarian |

Pengambilan jatah atomik: `mentor_beta_claim_action(p_user, p_turn_id, p_kind, p_worst_usd)` dalam satu transaksi di bawah advisory lock yang sama memeriksa kill switch, `ends_at`, status akun, consent, kuota hari/bulan akun, biaya akun bulan ini, dan plafon global untuk biaya terburuk aksi, lalu menyisipkan baris `mentor_beta_actions` (`turn_id`, `user_id`, `kind`, `claimed_at`, `lease_until`). Dua permintaan paralel tidak bisa sama-sama lolos dari sisa terakhir. Kunci aksi = `turn_id` + jenis, jadi percobaan ulang turn yang sama tidak mengambil jatah lagi.

Setiap panggilan provider sesudahnya tetap memanggil `mentor_beta_reserve` dengan `action_id`, `owner_id`, dan provider; reservasi per panggilan tetap memeriksa biaya akun dan plafon (dua lapis). Jumlah aksi dihitung dari `mentor_beta_actions`, yang tidak terhubung FK ke percakapan atau turn, sehingga menghapus percakapan tidak mengembalikan kuota. Kuota bulanan menghitung baris bulan itu; pergantian bulan tidak menghapus apa pun.

### 3. Kapan aksi gagal memakai kuota

Aturan tunggal: aksi **terpakai** bila ada setidaknya satu panggilan berbayar yang sudah dikirim (baris ledger GENERATE atau SEARCH dengan `action_id` itu). COUNT gratis tidak membuat aksi terpakai.

| Situasi | Kuota aksi | Biaya |
|---|---|---|
| Ditolak sebelum HTTP (rate limit, kuota, plafon, consent, akun dijeda, validasi, model tidak cocok) | Tidak ada aksi yang diklaim | 0 |
| Klarifikasi berita, konsep tanpa model, atau jawaban dari cache tanpa panggilan model | Tidak terpakai | 0 |
| COUNT gagal, generation tidak dikirim | Tidak terpakai | COUNT 0 |
| GENERATE terkirim lalu error provider, output tidak valid sesudah repair, atau fallback daftar sumber | Terpakai | Biaya terukur, atau reservasi bila biaya kosong |
| Pencarian Brave terkirim lalu gagal | Kuota pencarian terpakai | Reservasi tetap (biaya kosong) |
| Percobaan ulang turn yang sama (retry, polling, reload) | Tidak bertambah | Hanya panggilan baru yang dihitung |
| Worker mati sebelum panggilan berbayar | Klaim kedaluwarsa (`lease_until`) dan tidak terhitung; klaim aktif tetap dihitung selama lease agar paralel tidak lolos | 0 |

### 4. Data (migration aditif)

1. `mentor_ai_requests`: `owner_id uuid` (null untuk baris lama; tanpa FK agar riwayat tetap ada), `provider text not null default 'openai'`, `action_id uuid` (null untuk baris lama). Constraint `http` diperluas dengan `SEARCH`. Baris lama tidak diubah.
2. `mentor_beta_accounts` (status `active`/`paused`, maksimal 7 aktif), `mentor_beta_actions`, `mentor_spend_ceiling`.
3. Scope `BETA` di `mentor_ai_scopes` sebagai kill switch, dengan `ends_at` opsional. Tanpa aturan aktivasi + N hari.
4. `mentor_beta_state`, `mentor_beta_claim_action`, `mentor_beta_reserve`, dan fungsi penjaga plafon; `mentor_production_reserve` dan `mentor_ai_reserve` diganti (`create or replace`) hanya untuk menambah panggilan penjaga.

Hari dan bulan memakai UTC, konsisten dengan `mentor_usage_daily`.

### 5. Server

- Permit `betaLive` bila `MENTOR_BETA_ACCESS=on`; bila tidak, alur lama.
- Approval `evals/openai-approval-beta.json`, skema `BETA`: profil model, harga, COUNT 0, tarif Brave, kuota per jenis aksi, biaya per akun, plafon bulanan, maksimal 7 akun.
- `braveNews` dibungkus reservasi `SEARCH` sebelum HTTP; cache tidak menulis baris.
- UI: sisa aksi hari ini dan bulan ini per akun; angka teknis di detail.
- `envelope.prompt_versions` (tutor, observer, sintesis berita) dan versi per `provider_calls`.

### Usulan angka (bukan persetujuan pengeluaran)

| Batas | Usulan |
|---|---|
| Aksi teks per akun | 20/hari, 200/bulan |
| Aksi gambar per akun | 3/hari, 30/bulan |
| Pencarian berita per akun | 5/hari |
| Biaya per akun | USD0,50/bulan |
| Plafon global (OpenAI + Brave, semua scope) | USD20/bulan; log peringatan pada 50% dan 80% |
| Rate limit | Tetap seperti sekarang |

### Aktivasi bertahap

1. Migration (aditif; penjaga plafon tidak aktif sampai baris plafon dibuat).
2. Kode dengan flag mati.
3. Undangan lewat `MENTOR_SIGNUP_ALLOWLIST`; akun terverifikasi ditambahkan ke `mentor_beta_accounts` lewat langkah admin yang direview.
4. Baris plafon + approval beta + flag nyala; owner dan supervisor dipindah ke jalur beta.

## Rollback

Sesudah 11 November 11:22 UTC, scope lama sudah kedaluwarsa dan batas 21 hari sudah habis. Karena itu **mematikan flag tidak memulihkan AI**: alur lama kembali dipakai, menolak semua akun karena expiry, dan tetap fail closed. Pilihan dari yang paling ringan:

| Langkah | Efek |
|---|---|
| Jeda satu akun (`status = paused`) | Akun itu berhenti; akun lain jalan |
| Kill switch `BETA` mati | AI berhenti untuk semua akun beta; jalur lama tidak dipakai |
| Plafon `enabled` tetap | Tetap berlaku untuk jalur lama sesudah flag mati atau rollback kode, karena dijaga di database |
| Flag `MENTOR_BETA_ACCESS` mati | Kembali ke alur lama: AI mati untuk semua karena expiry |
| Rollback deployment | Sama dengan flag mati; data tambahan tetap ada dan tidak dibaca kode lama |
| Memulihkan AI di jalur lama | Butuh keputusan owner baru dan migration baru (melebihi batas 21 hari) |

Data baru tidak mengganggu kode lama: unit beta tidak berawalan `OWNER-PRODUCTION-`, sehingga `mentor_production_state` tidak menghitungnya; kolom baru boleh kosong.

## Regression yang dibutuhkan

### Kuota dan plafon

- Akun baru mendapat kuota sendiri; habisnya kuota satu akun tidak menahan akun lain; plafon global menahan semua akun dan semua jalur.
- Satu aksi gambar dengan observer + tutor + repair = 1 aksi gambar, 0 aksi teks, tetapi semua baris biaya tercatat.
- Klaim paralel dari dua permintaan untuk sisa jatah terakhir: tepat satu lolos.
- Tabel "kapan terpakai" di atas, baris per baris, termasuk retry dan lease kedaluwarsa.
- Pencarian Brave: masuk plafon dan kuota pencarian; cache tidak menulis; kegagalan mempertahankan reservasi.
- Pergantian bulan: kuota dan plafon bulan baru tersedia; hash ledger dan `mentor_beta_actions` lama identik.
- Menghapus percakapan tidak mengurangi aksi, biaya akun, atau plafon.
- Akun tidak aktif, tanpa consent, akun lain, kill switch, `ends_at`, lebih dari 7 akun, baris plafon hilang: ditolak sebelum HTTP.
- Akun belum terverifikasi tidak bisa login (Auth lokal).

### Migration dengan kode lama

Dijalankan di PGlite dengan semua migration termasuk yang baru:

- Seluruh tes `production-budget` dan `ai-budget` yang ada tetap lulus tanpa diubah (jalur lama memanggil RPC dengan signature lama, kedua overload).
- Panggilan `mentor_production_reserve` gaya kode lama menulis baris dengan `owner_id` dan `action_id` null serta `provider` `openai`, lalu `mentor_ai_record_usage` dan `mentor_production_state` memberi hasil identik dengan sebelum migration.
- Baris `SEARCH` dan baris beta (unit `BETA-…`) tidak mengubah `mentor_production_state` (`http`, `generations`, `committed`) maupun `mentor_ai_reserve` untuk scope lama.
- Tanpa baris plafon, reservasi lama identik; dengan baris plafon penuh, reservasi lama menolak `CEILING`, dan klien lama (`BudgetRefusal(String(data))`) menolak sebelum HTTP dengan pesan "budget menolak (CEILING)" (fail closed).
- `budgetedProvider` dari commit lama (`8a3953b`) memakai skema baru: tes unit yang ada di commit itu dijalankan ulang terhadap migration baru di CI.

## Keputusan sebelum implementasi

1. Angka di tabel usulan (atau angka lain); persetujuan pengeluaran terpisah dari review desain ini.
2. Plafon global bulanan dan sumber dananya; Brave tetap kredit gratis atau berbayar.
3. Aturan operasional untuk key Production di Preview/lokal/eval selama beta.
4. Owner dan supervisor ikut kuota per akun yang sama, atau mendapat batas sendiri.
5. Tanggal akhir beta (`ends_at`) atau tanpa akhir.
6. Apakah `MENTOR_SIGNUP_ALLOWLIST` tetap jadi mekanisme undangan (ya, dalam rancangan ini).

Belum termasuk: signup publik terbuka, penyedia email transaksional, setting password Supabase, dan perapian teks (Paket B).

## Implementasi (8 November 2026)

Flag `MENTOR_BETA_ACCESS` mati; tidak ada file approval beta, baris scope `BETA`, baris plafon, atau akun beta. Tanpa ketiganya, jalur beta menolak sebelum HTTP.

| Bagian | Isi |
|---|---|
| Migration `20261108000001_beta_access.sql` | Kolom `owner_id`, `provider`, `action_id` di ledger (baris lama: null/`openai`); `http` boleh `SEARCH`; tabel `mentor_beta_accounts`, `mentor_beta_consents`, `mentor_beta_actions`, `mentor_spend_ceiling`; `mentor_beta_state`, `mentor_beta_reserve`, `mentor_beta_consent`, `mentor_beta_add_account` (maksimal 7, hanya akun terverifikasi); trigger `mentor_ceiling_guard` di setiap insert ledger. |
| `src/mentor/core/beta-live.ts` | Permit beta, pembungkus Brave, `pickNewsSearch`. |
| `evals/openai-budget.ts` | Skema approval `BETA` (kuota per jenis aksi, biaya per akun, plafon bulanan, tarif Brave, maksimal 7 akun); tidak ada nilai default. |
| Route, halaman, `runTurn` | Permit beta dipilih sebelum permit lama; `runTurn` mengisi identitas worker (turn + attempt token) sesudah claim; UI menampilkan sisa aksi hari ini. |

Koreksi terhadap desain:

1. **Brave jalur lama tidak lagi mengandalkan expiry.** Pada kode baru, jalur `OWNER-PRODUCTION` tidak pernah mencari berita, dan beta menolak berjalan selama `MENTOR_NEWS_SEARCH_ENABLED=on` di deployment-nya. Env Vercel melekat pada tiap deployment saat dibuat: deployment lama yang sudah ada tetap membawa `MENTOR_NEWS_SEARCH_ENABLED=on` walaupun env proyek diubah. Karena itu rollback **tidak** boleh berupa alias ke deployment lama; rollback = deployment **baru** dari source lama, dibuat sesudah env proyek dimatikan (lihat Rollback). Berita beta memakai switch sendiri, `MENTOR_BETA_NEWS_ENABLED`, dan selalu lewat ledger.
2. **Worker:** setiap reservasi beta memeriksa bahwa turn milik akun itu, masih `PENDING`, dengan attempt token yang sama dan lease yang masih hidup. Worker lama setelah turn diambil ulang ditolak `STALE_ATTEMPT` sebelum HTTP; worker baru melanjutkan aksi yang sama tanpa kuota tambahan.
3. **Tercatat bukan berarti terkirim:** aksi terpakai begitu ada reservasi berbayar (GENERATE atau SEARCH) yang tercatat, terbukti terkirim atau tidak. Reservasi tanpa baris usage dilaporkan `uncertain`, dihitung dengan biaya reservasinya, dan tidak pernah dilepas otomatis. Aksi tanpa reservasi berbayar hanya menahan tempat selama lease turn masih hidup.
4. Pengambilan aksi terjadi pada reservasi pertama aksi itu, di transaksi dan lock yang sama dengan pemeriksaan kuota dan biaya, bukan di RPC terpisah. Review `c66c937`: aksi yang belum terpakai diperiksa ulang kuotanya setiap kali dilanjutkan (tempatnya bisa sudah dilepas saat lease mati dan diambil aksi lain), dan mendapat tempat di hari/bulan saat itu; aksi yang sudah terpakai dilanjutkan tanpa kuota baru di hari/bulan asalnya.
5. Plafon untuk jalur lama dijaga oleh trigger insert ledger (bukan dengan mengganti fungsi lama); kode lama menerima error RPC dan menolak sebelum HTTP ("budget menolak (UNAVAILABLE)").

### Konfigurasi yang disetujui owner (8 November 2026)

`evals/openai-approval-beta.json`: teks 10/hari–100/bulan, gambar 2/hari–10/bulan, pencarian berita baru 3/hari–30/bulan (hasil cache tidak memakai kuota pencarian, karena cache tidak menulis baris SEARCH); USD0,50 per akun per bulan; USD5 per bulan untuk semua akun, OpenAI dan Brave; sama untuk owner dan supervisor; maksimal 7 akun; tanpa expiry otomatis; kill switch tetap. File ini tidak mengaktifkan apa pun tanpa flag, scope, plafon, dan akun. Skema beta tidak punya `max_requests`: batas beta adalah aksi dan USD di database.

Pada 8 November (baca-saja), ledger November sudah berisi USD0,3358147 (USD0,0478147 terukur + USD0,288 reservasi COUNT lama yang biayanya kosong). Plafon November menghitungnya, jadi sisa November saat aktivasi sekitar USD4,66. Brave jalur lama bulan ini (6 pencarian, estimasi USD0,03) tidak ada di ledger dan tidak terhitung.

### Paket aktivasi (semua langkah menunggu go owner; belum dilakukan)

SQL admin yang direview: [beta-activation.sql](beta-activation.sql).

| # | Langkah | Detail | Verifikasi |
|---|---|---|---|
| 1 | Tutup berita jalur lama | Env Production `MENTOR_NEWS_SEARCH_ENABLED` dihapus/`off`; deployment **baru** dari source live (`8a3953b`), canonical dipindah. Deployment lama dengan env `on` tidak lagi menjadi target rollback | Guard, source hash, env berita mati di deployment baru |
| 2 | Migration Production | `20261108000001_beta_access.sql`, satu transaksi + riwayat | Tanpa baris plafon: `mentor_production_state` dan ledger identik (hash) |
| 3 | Deploy kode beta, flag mati | Source review final, `MENTOR_BETA_ACCESS` belum ada | Perilaku lama identik; tanpa permit beta |
| 4 | SQL blok 1 | Scope `BETA` mati, plafon USD5, owner + supervisor | `mentor_beta_state` kedua akun: `member` true, `enabled` false |
| 5 | Undangan | Owner memberi email untuk `MENTOR_SIGNUP_ALLOWLIST` (env, deployment baru); akun mendaftar dan verifikasi; SQL blok 2 per akun | `NOT_VERIFIED`/`FULL` menghentikan langkah |
| 6 | Nyalakan | Env `MENTOR_BETA_ACCESS=on`, `MENTOR_BETA_NEWS_ENABLED=on`; deployment baru; SQL blok 3 | Baca-saja dari pemakaian pertama tiap akun (consent beta baru per akun, baris ledger dengan `owner_id` dan `action_id`) |

Tidak ada pembelian paket layanan dalam langkah ini; Brave tetap pada paket yang ada.

### Rollback

| Langkah | Efek |
|---|---|
| `mentor_beta_accounts.status = 'paused'` | Satu akun berhenti |
| Scope `BETA` `enabled = false` | Semua akun beta berhenti |
| `MENTOR_BETA_ACCESS` mati | Deployment baru dari source yang sama dengan flag mati; kembali ke jalur lama yang sudah kedaluwarsa: AI mati untuk semua, tanpa pencarian berita |
| Rollback ke source lama | Deployment **baru** dari `git archive` SHA lama (mis. `8a3953b`), dibuat sesudah `MENTOR_NEWS_SEARCH_ENABLED` dimatikan di env proyek, diverifikasi (env berita mati, guard, source hash) lalu dijadikan canonical. Alias ke deployment lama yang sudah ada tidak dipakai, karena env-nya masih `on` |
| Baris plafon tetap ada | Tetap mengikat semua insert ledger, termasuk kode lama |
| Memulihkan AI di jalur lama | Keputusan owner dan migration baru |

### Tes

`tests/unit/beta-budget.test.ts` (PGlite, semua migration) dan `tests/unit/beta-live.test.ts` (permit dengan database tiruan). Termasuk worker lama setelah klaim diambil ulang, retry tanpa kuota ganda, crash sesudah reservasi, Brave, hapus percakapan, pergantian bulan dengan hash ledger, plafon atas jalur lama dan impor, serta kompatibilitas RPC lama. Tes `production-budget` yang ada lulus tanpa diubah.
