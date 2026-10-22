> **Readiness reconciliation, 22 October 2026:** [current evidence and exact gaps](PRODUCTION-READINESS-20261022.md). Canonical D83 build/CI verified; beginner Guide and owner mobile layout accepted within documented coverage. Actual smoke balance:12 HTTP/USD0.1478566; IMAGE preflight needs USD0.1624 and is blocked. Hosted kill-switch off/on and current-prompt chart/image acceptance remain unproven. No new model calls, budget changes or release promotion.

## Checkpoint aktual — 21 Oktober 2026, 18.22 ICT (UTC+7)

Production owner sedang fase **smoke**, belum dinyatakan lulus rilis. Source app yang dibangun: `1281a195b3b48d00b6882dca23c57015c11135b9`; CI [39533875517](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39533875517) PASS: lint/typecheck, 531 unit, 100 DB, 14 UI, 3 keyboard, 63 E2E dan enam trace.

- Target tetap terpisah: Supabase `mpimwcjehdbgzlpbwgbo`, Vercel `prj_FlqVtjqellFMSOeptE6GAGa3OYgl`. Server credentials dimasukkan owner sebagai Sensitive; nilainya tidak dibaca. Vercel Hobby dan Supabase Free; tidak upgrade.
- Owner akhirnya memilih email pribadi Supabase, menggantikan alamat Smartin. Auth memverifikasi email/password/login nyata; satu percakapan sudah dibuat. UUID owner terikat server. Allowlist pendaftaran dikosongkan kembali; public Supabase signup sebelumnya ditutup dan diverifikasi. Tidak memalsukan email verification atau consent.
- Screenshot owner `image(20261021-111842).png` memperlihatkan chart WETH/USDC 1h sudah dimuat, label historical/non-live dan konteks aktif. Ini bukti tampilan pada browser owner, bukan bukti kualitas respons AI.
- Penyebab chart sebelumnya tidak tersedia adalah origin mismatch: alias bersufiks team berbeda dari `VERCEL_PROJECT_PRODUCTION_URL`. Canonical sekarang **https://ai-trading-mentor-production.vercel.app**. Domain terverifikasi milik project; guard tidak dilonggarkan. Diagnostic build sengaja berhenti sesudah metadata platform non-secret; bukan regresi app. Build baru memeriksa kecocokan project dan origin, keduanya true.
- Deployment smoke **`dpl_G2d3GdkVnNFLADNCzDjo98Dhcz34`** READY dan canonical alias diarahkan ke sana. Enam trace dan audit secret **7 nilai /737 file, nihil** PASS. Env live/image aktif, tutor Luna + observer Sol sesuai approval, fallback tetap off. SSO diperketat ke **all deployments** setelah canonical domain tidak tercakup oleh all_except_custom_domains; pemeriksaan tanpa sesi pada /login dan API sebelumnya mengarah302 ke SSO. Tidak memakai bypass link atau membuka secret.
- Scope `OWNER-PRODUCTION` diaktifkan sekali pada **2026-10-21T11:22:37.268472Z**, expiry **2026-11-04T11:22:37.268472Z** (4 Nov 18.22 ICT), tanpa renewal. Maksimum USD5 /250 HTTP /125 generation agregat lintas percakapan; fase smoke dibatasi USD1 /40 HTTP di dalam total. Consent tetap **null**, usage 0 saat aktivasi. Pemeriksaan UUID lain menghasilkan null. Perubahan fase/redeploy tidak boleh mereset waktu atau ledger.
- Tarif Standard diverifikasi ulang pada halaman model resmi OpenAI 21 Okt: Luna input/output0.10/0.50, Sol2/10 USD per1M; COUNT0.024 tetap **reservasi konservatif**, bukan klaim tarif publik atau biaya aktual. Tidak melakukan call model saat persiapan ini.

**Masih terbuka:** owner klik consent di aplikasi, smoke teks/chart/image nyata dan review isi/error/ledger; uji kill switch pada target hosted; update Auth Site URL/redirect canonical oleh owner (connector tidak menyediakan Auth-config); verifikasi penghapusan dua credential target Production yang keliru di project Preview (original target Preview tetap dipertahankan). SMTP sendiri belum disiapkan: onboarding pribadi memakai email anggota organisasi. Belum merge PR#2, belum fase penggunaan owner umum, belum ada klaim Production diterima. Auto-review menolak enable autoExposeSystemEnvs dan protected fetch yang membuat bypass23jam; kedua tindakan tidak dilakukan.

### Gate pada checkpoint ini

- [x] Target, migrations/RLS/cron, CI dan build source aktual diverifikasi.
- [x] Owner signup/login nyata, signup ditutup kembali, historical display dilihat owner.
- [x] Guard origin diperbaiki melalui konfigurasi canonical; identitas project/origin diperiksa saat build.
- [x] Aktivasi pertama fase smoke dengan batas/periode yang sudah disetujui; consent belum dicatat.
- [ ] Consent owner dan smoke respons nyata dengan review kualitas, pemakaian dan kill switch.
- [ ] Auth canonical URLs dan cleanup env salah di Preview diverifikasi.
- [ ] Penerimaan rilis owner, perubahan fase tanpa reset ledger, review/merge PR#2.

---

**Bagian di bawah adalah riwayat sebelum checkpoint di atas; status belum deploy/signup terbuka di sana tidak lagi menggambarkan kondisi aktual.**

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
