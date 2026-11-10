# Paket rollout beta undangan (D-97) — untuk disetujui

Status: **rencana, belum dijalankan**. Tidak ada perubahan Production sampai owner memberi go per gate. Source beta: `36dfcae` (atau SHA final sesudah review). Production sekarang: canonical `dpl_69fY4B5C…` (source `8a3953b`, D-96), jalur lama `OWNER-PRODUCTION` kedaluwarsa 11 November 2026 11:22 UTC.

Aturan untuk semua gate: deployment hanya dari `git archive` SHA persis lewat `vercel deploy --prod --skip-domain`; verifikasi source hash, build log (trace dan audit secret) dan guard sebelum alias; snapshot state + hash ledger sebelum dan sesudah; tanpa panggilan Brave/model oleh agen; setiap gate punya rollback sendiri. Alias **tidak pernah** diarahkan ke deployment lama yang masih membawa `MENTOR_NEWS_SEARCH_ENABLED=on`.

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

## Gate 4 — SQL blok 1 (scope beta mati, plafon USD5, owner + supervisor)

1. Preflight blok 0 dari [beta-activation.sql](beta-activation.sql).
2. Jalankan blok 1 sebagai satu transaksi; hasil selain `OK` membatalkan seluruh blok.
3. Verifikasi: `mentor_beta_state` kedua akun `member` true, `enabled` false, `ceiling_usd` 5; ledger identik.

Rollback gate 4: `delete` baris akun beta, plafon dan scope `BETA` (belum ada pemakaian). Selama scope mati, tidak ada pengeluaran.

## Gate 5 — undangan (maksimal 5 akun baru)

1. Owner memberi email; `MENTOR_SIGNUP_ALLOWLIST` di env Production, deployment baru dari SHA yang sama.
2. Akun mendaftar dan memverifikasi email sendiri (agen tidak membuat akun).
3. Blok 2 per akun; `NOT_VERIFIED`, `EXISTS` atau `FULL` membatalkan langkah itu.

Rollback gate 5: hapus email dari allowlist (deployment baru); `mentor_beta_accounts.status = 'paused'` untuk akun yang sudah ditambahkan.

## Gate 6 — nyalakan

1. Env `MENTOR_BETA_ACCESS=on` dan, bila berita dipakai, `MENTOR_BETA_NEWS_ENABLED=on`; deployment baru dari SHA yang sama, verifikasi seperti gate 3.
2. Blok 3: scope `BETA` `enabled = true`.
3. Verifikasi baca-saja dari pemakaian pertama tiap akun (bukan panggilan khusus): consent beta tercatat; baris ledger membawa `owner_id`, `action_id`, `provider`; COUNT 0; aksi dan biaya per akun sesuai; plafon bulan berjalan termasuk USD0,3358 yang sudah ada di November.

Rollback gate 6, dari yang paling ringan: jeda satu akun; scope `BETA` mati; deployment baru dengan flag mati. Ketiganya membuat AI berhenti, bukan kembali ke jalur lama (sudah kedaluwarsa).

## Waktu

Gate 1–4 bisa dijalankan sebelum 11 November 11:22 UTC tanpa mengubah akses siapa pun. Bila gate 6 belum dinyalakan sebelum waktu itu, AI owner dan supervisor berhenti di antaranya.

## Keputusan owner per gate

| Gate | Yang perlu disetujui |
|---|---|
| 1 | Mematikan berita jalur lama sekarang |
| 2 | Migration di database Production |
| 3 | Deployment kode beta dengan flag mati |
| 4 | Plafon USD5 dan dua akun pertama di database |
| 5 | Lima email undangan |
| 6 | Waktu menyalakan, dan apakah berita beta ikut menyala |
