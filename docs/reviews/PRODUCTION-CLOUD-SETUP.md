# Production owner — pemisahan target dan pemeriksaan cloud

21 Oktober 2026 · D-76 · source dasar 7b6e9d5 · belum deploy/rilis.

## Target yang dibuat

| Resource | Preview existing | Production baru |
| --- | --- | --- |
| Supabase | nsjyakdlrlmhcoliqddo | mpimwcjehdbgzlpbwgbo |
| Vercel | prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4 | prj_FlqVtjqellFMSOeptE6GAGa3OYgl |
| Nama | AI-Trading-Mentor-Preview / ai-trading-mentor-preview | AI-Trading-Mentor-Production / ai-trading-mentor-production |

Owner memilih organisasi Supabase AI Trading Mentor (ikxmwubmazbzosceiflr). get_cost memberi USD0/month untuk proyek baru pada plan Free; tidak ada upgrade/biaya infra berbayar yang disetujui atau dipesan. Supabase Production ACTIVE_HEALTHY, Singapore; sebelum migrations public kosong dan history kosong. Vercel Production dibuat tanpa Git connection, deployment atau domain. SSO default all_except_custom_domains. Opsi build machine awal ditolak plan; pembuatan tanpa opsi itu berhasil, tidak melakukan upgrade. Plan/usage/billing Vercel tetap perlu diverifikasi sebelum deployment; respons metadata team tidak menampilkan billing.

## Schema dan keamanan aktual

- 14 migration existing dari source 7b6e9d5 diterapkan berurutan, tanpa reset atau import data. Semuanya dicocokkan dengan Git blob SHA; SQL yang tersimpan di history cocok byte-for-byte lewat MD5 dengan source.
- MCP memberi version timestamp saat eksekusi. Setelah verifikasi 15 nama/SQL yang tepat (termasuk perbaikan di bawah), metadata version/name diselaraskan secara atomik ke filename repo. SQL/statements history dipertahankan; tidak menandai migration yang belum dijalankan sebagai applied.
- Semua 13 tabel mentor: RLS on; tidak ada privilege SELECT/INSERT/UPDATE/DELETE untuk anon/authenticated. Seluruh 19 fungsi mentor: EXECUTE browser ditolak dan SECURITY INVOKER, bukan DEFINER.
- Cron mentor-expire-attachments aktif setiap jam menit 17; mentor-rate-cleanup aktif setiap jam menit 43.
- Hitungan awal aktual: auth users 0, conversations 0, AI scopes 0, AI requests 0, usage 0. Permit Production tanpa scope mengembalikan null; AI belum aktif dan periode 14 hari belum dimulai.
- Advisor semula WARN pada mutable search_path untuk 19 fungsi. Migration additive 20261021022650_lock_mentor_function_search_path.sql mengunci semuanya ke empty path; badan fungsi/hak akses tetap. Sesudah apply: mutable_paths 0, security_definers 0; advisor security tidak lagi memiliki WARN/ERROR.
- Advisor masih memuat 13 INFO [RLS enabled no policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), sesuai desain backend-only dengan deny-by-default. Tidak menambahkan policy browser untuk menghilangkan INFO.
- Satu pemanggilan migration ditolak konektor dengan Invalid or expired requestState. Riwayat diperiksa dahulu: migration belum masuk; satu percobaan ulang berhasil. Tidak menggandakan migration.

## Bukti tes dan batasnya

Sebelum migration baru: dua regression gagal; config path null dan helper hashtext dari schema pemanggil dieksekusi. Setelah perbaikan: tests/unit/production-budget.test.ts **14/14 PASS** pada PGlite (12 baseline + 2 baru), termasuk binding Preview dan budget lintas percakapan. Ini bukan call model atau hosted smoke. Full CI setelah perubahan ini belum selesai pada saat pencatatan. CI sebelumnya 39456580517 pada 7b6e9d5 PASS seluruhnya (529 unit/100 DB/14 UI/3 keyboard/63 E2E/build); jangan mengekstrapolasi PASS itu ke migration baru.

## Environment dan blocker rilis

11 env awal disimpan encrypted, **target production saja** di proyek Vercel Production: URL + publishable key milik DB baru, exact project/ref, model/cap tutor, flag Production live/chart/image/Preview/fallback off. Tidak menyalin env/key/data Preview. Modern publishable key dipakai di nama env frontend existing; nilainya tidak dicatat di repo. Tidak memasukkan service key, OpenAI key, owner UUID atau origin fiktif.

GET /auth/v1/settings dengan publishable key Production menunjukkan **disable_signup=false**, mailer_autoconfirm=false, anonymous_users=false. Jadi signup belum tertutup dan **rilis diblokir**. Akun owner, URL redirect/origin, password/session policy dan secure server credential belum disiapkan. Konektor Supabase hanya mengekspos proyek/SQL/publishable keys; tidak memiliki operasi Auth config atau secret-key management. Jangan mengubah auth.users via SQL, memalsukan verifikasi email/consent, mengambil cached token, atau menyalin secret Preview sebagai jalan pintas.

Berikutnya: dashboard Supabase untuk menutup signup dan konfigurasi Auth/credential yang diperlukan; akses Browser fallback memerlukan persetujuan sesuai instruksi tool Browser. Kemudian cek plan Vercel, akun owner/consent, exact staged Production build + smoke dalam jatah 40 HTTP/USD1, baru promosi. Tidak ada deploy/pengiriman email/call OpenAI/aktivasi AI di pekerjaan ini. Jatah USD5 belum digunakan.
