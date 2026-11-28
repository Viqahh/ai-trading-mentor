# Paket rollout beta undangan (D-97) — untuk disetujui

Status: **gate 1–4 dan 6 selesai; gate 5 ditunda; UAT gambar owner 26 November dan berita silver 28 November PASS**. Beta aktif untuk owner dan supervisor sejak 11 November 2026 08:42 UTC. Source beta awal: `24dc5b50e132d3692a622712fc4baa0ac7b8d3fe`; canonical terkini `dpl_6ALAeqesDtoQsBTCSE93y9n3EhxL` (source `8104a628f9c2ed0aa2f33eb6059d4bf603345feb`). Jalur lama `OWNER-PRODUCTION` kedaluwarsa 11 November 2026 11:22 UTC dan tidak dipakai lagi. Hasil tiap gate ada di bawah bagiannya masing-masing.

Aturan untuk semua gate: deployment hanya dari `git archive` SHA persis lewat `vercel deploy --prod --skip-domain`; verifikasi source hash, build log (trace dan audit secret) dan guard sebelum alias; snapshot state + hash ledger sebelum dan sesudah; tanpa panggilan Brave/model oleh agen; setiap gate punya rollback sendiri. Alias **tidak pernah** diarahkan ke deployment lama yang masih membawa `MENTOR_NEWS_SEARCH_ENABLED=on`.

## UAT berita owner — 28 November 2026

Source `97b9c95` dirilis dari git archive ke staged `dpl_F8WE3Vy5S4bwb8mUpsZKyxWMCN5w` lalu canonical setelah source hash, build trace, audit secret, guard, dan env metadata lulus. UAT pertama menampilkan fallback karena dua keluaran model melanggar validator; ledger tetap selesai (SEARCH USD0,005, TEXT PRIMARY/REPAIR USD0,0007397). Koreksi prompt saja `news-s8` pada `8104a62` lulus 234 tes terarah, typecheck, build lokal; staged `dpl_6ALAeqesDtoQsBTCSE93y9n3EhxL` READY, 156 file cocok hash, enam trace memuat approval beta, audit secret nihil, guard staged/canonical sama. Canonical sekarang deployment koreksi itu. Tidak ada env, database, kuota, atau plafon yang diubah.

Owner mengulang pertanyaan silver dalam percakapan baru. Turn `3e7ee6f9` COMPLETED dengan tiga sumber yang mendukung jawaban, tanpa repair. Jawaban membedakan laporan Jumat 27 November dari pencarian Sabtu 28 November pukul 21:12 WIB; kondisi/harga Sabtu tidak diklaim tersedia. Ledger owner: satu SEARCH Brave USD0,005 dan satu TEXT OpenAI USD0,0003515 (COUNT USD0), semua `OK`, total USD0,0053515, `uncertain` 0. Owner menerima jawaban ini. SEARCH hari itu 3/3 sehingga tes berbayar berikutnya menunggu kuota harian. Rollback: alihkan alias ke `dpl_F8WE3Vy5S4bwb8mUpsZKyxWMCN5w` bila koreksi perlu dibatalkan (fallback silver dapat kembali), atau `dpl_8r9aq3c4cWRUNGix43NCvp7FJALh` untuk melepas fitur berita sambil mempertahankan upload Safari. Rincian di [STATUS](../STATUS.md).

## UAT gambar owner — 26 November 2026

Perbaikan metadata `5d7c376` dirilis lebih dulu. Safari kemudian menampilkan “Load failed” sebelum POST upload mencapai Vercel. Probe endpoint tanpa sesi mencapai 401, sehingga kegagalan tersebut tidak membuktikan masalah auth, payload atau storage. Commit `5953f9e` membaca byte file sebelum `fetch` dan membedakan gagal baca file, jaringan, HTTP dan preview. Penyebab internal Safari tidak terekam. Setelah staged build READY (156 file cocok Git, enam trace, audit secret nihil), guard dan snapshot database/katalog lulus, canonical diarahkan ke `dpl_8r9aq3c4cWRUNGix43NCvp7FJALh`; env beta/news tetap sesuai. Rollback kode: alias kembali ke `dpl_ADdMDuDuA41nJSHcSAkJ2GN9ytkW`, yang berisiko mengembalikan kegagalan upload Safari.

Owner mengunggah `fixtures/ta3/clear.png` di Safari: POST attachments 200, GET preview 200, PNG 960×540 tersimpan sebagai draft; upload saja tidak membuat request model. Turn `fe68f281` menyebut WETH/USDC dan 1h sebagai label terbaca yang belum dikonfirmasi. Turn `9a4ba594` mengirim `lbl-1`/`lbl-2` pada observation `6712953c` yang sama dan menjawab keduanya sebagai label terkonfirmasi tanpa meminta konfirmasi ulang. Owner menerima kedua jawaban. Satu aksi IMAGE dan satu TEXT, semua enam baris ledger selesai `OK`; biaya aktual USD0,0154853, COUNT USD0, `uncertain` 0. Rincian source, tes, guard, kuota, biaya dan batas cakupan ada di [STATUS](../STATUS.md). UAT ini menerima fixture dan akun owner tersebut; gambar lain belum dinilai.

## Gate 1 — tutup berita jalur lama (env + deployment baru, source lama)

1. Snapshot: deployment canonical, state dua akun, hash ledger, env (nama dan `updatedAt`, tanpa nilai).
2. Hapus `MENTOR_NEWS_SEARCH_ENABLED` dari env Production (atau set `off`).
3. Deployment baru dari `8a3953b`; verifikasi: 6 trace, audit, source hash, guard; env deployment tanpa berita (`vercel env` metadata + perilaku: jalur lama tidak mencari).
4. Alias canonical; verifikasi ulang guard dan snapshot identik.

Efek: berita mati untuk semua (jalur lama sudah tidak boleh mencari). Rollback gate 1: deployment baru dari `8a3953b` dengan env berita `on` lagi hanya dengan keputusan owner; deployment lama tidak dipakai.

## Gate 2 — migration Production

1. Snapshot, termasuk `pg_get_functiondef` fungsi lama dan hash ledger.
2. Terapkan `supabase/migrations/20261108000001_beta_access.sql` dalam satu transaksi + baris `schema_migrations` (pola D-95, isi dari `git show <SHA>:…`).
3. Verifikasi baca-saja: kolom baru null/`openai` pada semua baris lama; `mentor_production_state` kedua akun identik; hash ledger identik; tidak ada baris `BETA`, plafon, atau akun beta; hak eksekusi fungsi baru hanya `service_role`.

Rollback gate 2: tidak diperlukan selama tidak ada baris plafon (perilaku lama identik). Bila tetap harus dibatalkan, migration pembalik terpisah yang direview (drop trigger dan objek baru); kolom baru pada ledger dibiarkan.

Hasil gate 1 dan 2: gate 1 selesai 10 November (canonical `dpl_AXjoQVbQaiN2gQLy34BFWWfyWSWw`, source `8a3953b`, env berita dihapus, state identik). Migration gate 2 diterapkan 10 November 02:47 UTC; semua cek lulus kecuali satu: default ACL Supabase memberi `EXECUTE` `mentor_ceiling_guard()` ke `PUBLIC`/`anon`/`authenticated` (fungsi trigger lama tidak), dan `mentor_beta_add_account` ke `service_role`. Gate berhenti; diperbaiki di gate 2b.

## Gate 2b — koreksi ACL (sebelum gate 3)

1. Snapshot baca-saja (`ACL`, katalog, state).
2. Terapkan `supabase/migrations/20261110000001_beta_acl_fix.sql` dalam satu transaksi + baris `schema_migrations` (pola gate 2). Isinya hanya `revoke`/`grant`; `20261108000001` tidak diubah.
3. Verifikasi: `mentor_ceiling_guard()` ACL `{postgres, service_role}`; `mentor_beta_add_account` ACL `{postgres}` (SQL admin blok 1 dijalankan `postgres`, pemilik fungsi); definisi fungsi, trigger, constraint, kolom, hash ledger dan state kedua akun identik.

Tidak diubah di gate 2b: hak tabel. `service_role` punya hak tulis penuh pada keempat tabel beta lewat default ACL; runtime hanya butuh tulis pada `mentor_beta_actions` dan `mentor_beta_consents` (fungsi `security invoker`), baca pada `mentor_beta_accounts` dan `mentor_spend_ceiling`. Pengetatan hak tabel = keputusan owner terpisah.

Rollback gate 2b: tidak diperlukan (hanya mencabut hak yang tidak dipakai runtime); bila perlu, `grant` yang sama dikembalikan lewat migration yang direview.

## Gate 3 — kode beta, flag mati

1. Deployment baru dari SHA beta final, env tanpa `MENTOR_BETA_ACCESS`.
2. Verifikasi: trace `/`, `/learn`, `/api/mentor/live`, turns memuat `evals/openai-approval-beta.json` (build log); source hash; guard; snapshot identik; jalur lama tetap menolak sesudah expiry dan tidak mencari berita.

Rollback gate 3: deployment baru dari `8a3953b` (env berita tetap mati).

Hasil gate 3 (10 November 08:46 UTC): canonical `dpl_7o3CA3zY3HW8z8qCr5jXJbgyVVtS` dari `24dc5b5`, CI 42550534209 attempt 1. Flag `MENTOR_BETA_ACCESS`, `MENTOR_BETA_NEWS_ENABLED` dan `MENTOR_NEWS_SEARCH_ENABLED` tidak ada di env. 6 trace (turns, `/`, `/learn`, live memuat `evals/openai-approval-beta.json`), audit 9 nilai / 741 file nihil, 154 file source identik hash Git tanpa path privat, guard sama, snapshot dan katalog identik.

## Gate 3b — hak tabel beta (sebelum gate 4)

Migration `20261110000002_beta_table_acl.sql` membatasi `service_role` ke apa yang dipakai RPC: `SELECT` pada keempat tabel, `INSERT` pada `mentor_beta_consents` dan `mentor_beta_actions`, `UPDATE (claimed_at)` pada `mentor_beta_actions`. Hak `postgres` tetap; `anon` dan `authenticated` tetap nol.

Diterapkan 11 November 06:02 UTC dari blob commit `7bc9392`, satu transaksi + baris `schema_migrations`. Diuji dulu di Supabase lokal dengan role asli ([beta-table-acl.sql](../../tests/db/beta-table-acl.sql)): consent, reservasi baru dan retry, trigger plafon tetap jalan; `service_role` ditolak menulis akun dan plafon; blok 1 tetap lulus sebagai `postgres` dalam transaksi uji yang di-rollback. Uji itu gagal tanpa migration. Query verifikasi `aclexplode` mencakup hak level kolom dan `MAINTAIN` (Production PostgreSQL 17.11).

Rollback gate 3b: `grant` yang dicabut dikembalikan lewat migration yang direview.

## Gate 4 — SQL blok 1 (scope beta mati, plafon USD5, owner + supervisor)

1. Preflight blok 0 dari [beta-activation.sql](beta-activation.sql).
2. Jalankan blok 1 sebagai satu transaksi; hasil selain `OK` membatalkan seluruh blok.
3. Verifikasi: `mentor_beta_state` kedua akun `member` true, `enabled` false, `ceiling_usd` 5; ledger identik.

Rollback gate 4: `delete` baris akun beta, plafon dan scope `BETA` (belum ada pemakaian). Selama scope mati, tidak ada pengeluaran.

Hasil gate 4 (11 November 06:04:54 UTC, blok 1 dijalankan owner): 2 akun aktif (`owner`, `supervisor`), plafon USD5 nyala, scope `BETA` ada dan **mati**, tanpa aksi atau consent. `mentor_beta_state` kedua akun `member` true, `enabled` false, `ceiling_usd` 5. Hash ledger identik (178 baris, request `d9b1d72f…`, usage `6d8e184b…`).

## Gate 5 — undangan (maksimal 5 akun baru)

1. Owner memberi email; `MENTOR_SIGNUP_ALLOWLIST` di env Production, deployment baru dari SHA yang sama.
2. Akun mendaftar dan memverifikasi email sendiri (agen tidak membuat akun).
3. Blok 2 per akun; `NOT_VERIFIED`, `EXISTS` atau `FULL` membatalkan langkah itu.

Rollback gate 5: hapus email dari allowlist (deployment baru); `mentor_beta_accounts.status = 'paused'` untuk akun yang sudah ditambahkan.

Status gate 5: **ditunda** atas keputusan owner. Belum ada email undangan, `MENTOR_SIGNUP_ALLOWLIST` belum diset, dan beta tetap dua akun.

## Gate 6 — nyalakan

1. Env `MENTOR_BETA_ACCESS=on` dan, bila berita dipakai, `MENTOR_BETA_NEWS_ENABLED=on`; deployment baru dari SHA yang sama, verifikasi seperti gate 3.
2. Blok 3: scope `BETA` `enabled = true`.
3. Verifikasi baca-saja dari pemakaian pertama tiap akun (bukan panggilan khusus): consent beta tercatat; baris ledger membawa `owner_id`, `action_id`, `provider`; COUNT 0; aksi dan biaya per akun sesuai; plafon bulan berjalan termasuk USD0,3358 yang sudah ada di November.

Rollback gate 6, dari yang paling ringan: jeda satu akun; scope `BETA` mati; deployment baru dengan flag mati. Ketiganya membuat AI berhenti, bukan kembali ke jalur lama (sudah kedaluwarsa).

Hasil gate 6 (11 November 2026): `MENTOR_BETA_ACCESS=on` diset, kedua flag berita **tetap tidak ada**. Canonical `dpl_Gf6ZszT9xBsgxZS1cyRQgcBJE7Xw` dari `24dc5b5` pukul 08:16 UTC; 6 trace dengan `evals/openai-approval-beta.json`, audit nihil, 154 file source identik hash Git, guard sama, snapshot identik (scope masih mati saat itu). Blok 3 dijalankan owner; scope `BETA` `enabled` true, `beta_ends_at` null.

Uji teks pertama (baca-saja, bukan panggilan khusus agen): owner 08:39 dan supervisor 08:42 UTC. Consent tercatat untuk keduanya; satu aksi `TEXT` per turn; tiap turn memberi dua baris ledger `runner='beta'`, `unit='BETA-TEXT#1'`, `provider='openai'`, dengan `owner_id` dan `action_id` terisi. COUNT `reserved_usd` 0 dan `cost_usd` 0; GENERATE owner USD0,0004108, supervisor USD0,0004312. Owner memakai dua turn lagi 12 November. Per 17 November: 4 aksi `TEXT` (owner 3, supervisor 1), 8 baris beta, semua ber-usage `OK`, `uncertain` 0, `account_month_usd` owner USD0,0014491 dan supervisor USD0,0004312, `month_spend` USD0,337695 dari plafon USD5.

Uji gambar pertama (owner, 18 November 02:51 UTC, turn `b1d2d8b4`, fixture `fixtures/ta3/clear.png`): jalur `IMAGE` **berjalan benar secara teknis**, tapi jawaban ke user tidak memakai label yang sudah terbaca. Rinciannya di bawah.

## Berita beta — dinyalakan 17 November 2026

`MENTOR_BETA_NEWS_ENABLED=on`; `MENTOR_NEWS_SEARCH_ENABLED` tetap tidak ada (jalur lama menyala akan membuat jalur beta menolak). Canonical `dpl_6CbocaGMb7XEhdt7cdVoqKJegML6` dari `24dc5b5` pukul 14:32 UTC; verifikasi sama seperti gate 6 (6 trace, audit nihil, 154 file source identik, guard, snapshot identik). Tarif approval `brave_usd_per_search` USD0,005, kuota `SEARCH` 3/hari dan 30/bulan.

Smoke test berita **PASS untuk supervisor** 17 November 14:53–14:54 UTC, turn `3874158c` ("berita terbaru yang memengaruhi harga emas hari ini"), baca-saja:
- Satu pencarian baru (`cached: false`), `provider='brave'`, unit `BETA-SEARCH#1`, reservasi dan biaya USD0,005, `result_count` 5, `owner_id` dan `action_id` terisi.
- Satu turn memakai **dua aksi**: satu `SEARCH` dan satu `TEXT` (desainnya memang begitu).
- Satu **repair**: panggilan model pertama `INVALID` ("SUMMARY wajib cite sumber", "Ringkasan 222 kata terlalu panjang"), repair `OK`. `attempt_count` 1, tanpa fallback. Kuota aksi terpotong sekali, biaya model dua kali: USD0,0004559 + USD0,0005904; kedua COUNT nol dengan `input_matches_count` true.
- **Total turn USD0,0060463.** `account_month_usd` supervisor USD0,0064775 dari USD0,50; `month_spend` USD0,3437413 dari USD5; `uncertain` 0.
- Isi jawaban dan tanggal cocok dengan kelima sumber tersimpan (semua https, 16–17 November, dalam jendela 24 jam); semua `timeUnverified` true dan jawaban menyebut itu di tiap bagian.

**Berita untuk owner belum diuji.** Tarif Brave di dashboard belum dicocokkan dengan USD0,005 yang dibukukan.

Rollback berita beta: hapus `MENTOR_BETA_NEWS_ENABLED` lalu deployment **baru** dari SHA yang sama (env mengikat saat build); teks beta tetap hidup.

## Uji gambar beta — 18 November 2026 (owner)

Turn `b1d2d8b4`, fixture `fixtures/ta3/clear.png` (`REVIEWED`, sintetis, 960×540). Hash simpanan berbeda dari berkas asli karena upload selalu di-encode ulang ke PNG oleh sharp; identitas dipastikan dari dimensi dan isi label, bukan hash.

**Ledger, kuota dan biaya — PASS:**
- Empat baris `BETA-IMAGE#1`, satu `action_id` `c37b3ffb`, `owner_id` owner. Observer `gpt-6-sol` COUNT 0 lalu GENERATE USD0,01207 (reservasi USD0,02328); tutor `gpt-6-luna` COUNT 0 lalu GENERATE USD0,0006376. Total **USD0,0127076**, jauh di bawah batas terburuk approval USD0,0904 per aksi.
- Satu aksi `IMAGE` (1/2 hari, 1/10 bulan), tanpa repair, `attempt_count` 1, tanpa fallback. `uncertain` 0. Owner `account_month_usd` USD0,0141567 dari USD0,50; `month_spend` USD0,3564489 dari USD5.

**Observasi visual — cocok dengan ground truth manifest:** `quality` CLEAR; observer membaca `WETH/USDC`, `1h`, `Uniswap V2`, empat label sumbu harga (2360, 2340, 2280, 2240 — maksimal 4 memang aturan prompt), empat label waktu termasuk `15:00`, dan price tag `2257.83`. Semuanya sama persis dengan manifest. Jumlah candle (16) tidak dihitung observer.

**Temuan terbuka:** jawaban ke user menyatakan simbol, timeframe, label harga dan harga terakhir "tidak dapat dipastikan", padahal semuanya sudah terbaca. Itu konsekuensi aturan `IMAGE_RULE_3`: angka label hanya boleh disebut bila ada di `confirmed_labels`, dan `resolutions` turn ini kosong karena user belum mengonfirmasi label. Masalahnya `follow_up` juga `null`, jadi turn berakhir tanpa menawarkan konfirmasi dan hasil pembacaan tidak pernah sampai ke user. Uji lanjutan: konfirmasi simbol/timeframe lebih dulu (alur `CONFIRM`, dihitung sebagai aksi `TEXT`), lalu tanya ulang.

## Waktu

Gate 1–4 bisa dijalankan sebelum 11 November 11:22 UTC tanpa mengubah akses siapa pun. Bila gate 6 belum dinyalakan sebelum waktu itu, AI owner dan supervisor berhenti di antaranya.

Terlaksana: gate 6 menyala 11 November 08:42 UTC, sekitar 2,5 jam sebelum jalur lama kedaluwarsa, jadi tidak ada jeda akses.

## Keputusan owner per gate

| Gate | Yang perlu disetujui |
|---|---|
| 1 | Mematikan berita jalur lama sekarang |
| 2 | Migration di database Production |
| 3 | Deployment kode beta dengan flag mati |
| 4 | Plafon USD5 dan dua akun pertama di database |
| 5 | Lima email undangan |
| 6 | Waktu menyalakan, dan apakah berita beta ikut menyala |
