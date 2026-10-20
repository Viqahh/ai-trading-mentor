# Chart historis di Preview privat

19 Oktober 2026 · instruksi owner: lanjutkan chart historis Preview setelah M3 CLOSED.

## Cakupan

Menampilkan snapshot fixture historis yang sama pada akun owner di Preview privat. Bukan feed live, sumber baru, integrasi TA4, evaluasi kualitas chart, atau izin mengirim chart ke model. M3 tetap CLOSED; ini pekerjaan terpisah.

Metadata historis, attribution, fingerprint, candle, reference pendidikan dan `review_scope: LOCAL_DEVELOPMENT_ONLY` tetap utuh. Nilai review scope mencatat asal review fixture; izin display Preview diputuskan terpisah di server berdasarkan instruksi owner ini. Tidak mengarang review manusia/pilot atau meningkatkan status review data.

## Izin server

- Development/test lokal tetap berjalan.
- Hosted harus `VERCEL_ENV=preview`, `MENTOR_HISTORICAL_PREVIEW_ENABLED=true`, dan `VERCEL_PROJECT_ID` harus sama dengan `MENTOR_PREVIEW_PROJECT_ID` yang sudah dipakai pengaman Preview.
- `MENTOR_HISTORICAL_PREVIEW_USERS` berisi UUID akun yang diizinkan, dipisahkan koma. Kosong atau satu entri tidak valid menolak seluruh daftar. Identitas berasal dari sesi terverifikasi, bukan body request.
- Factory, create snapshot dan read snapshot memakai keputusan yang sama. Akun yang tidak diizinkan ditolak sebelum akses database.
- Ownership percakapan/snapshot, katalog fixture, schema dan fingerprint tetap divalidasi.
- Production tetap ditolak meski flag dan daftar UUID terpasang.
- Server mengirim kemampuan display ke UI. Tombol muat chart tidak ditawarkan bila tidak tersedia.
- Izin display tidak memerlukan key AI, consent/scope AI, atau flag live. Larangan model nyata untuk chart historis tetap di jalur turn sebelum claim, quota dan provider.

## Verifikasi offline

- Lint dan typecheck: PASS.
- Unit: 487/487 PASS (473 baseline + 14 izin/ownership/no-AI).
- UI komponen nyata dengan API simulasi: 13/13 PASS (12 baseline + 1 kontrol chart yang tidak tersedia).
- Regression pada source 92a4b55: 4 unit gagal pada penolakan/akses Preview yang lama; regression UI gagal karena tombol chart masih muncul ketika kemampuan display false. Source baru dipulihkan setelah reproduksi.
- DB Supabase dan baseline E2E full-stack: NOT_RUN di runtime Codex ini (tidak ada Docker/Supabase lokal atau akun dev lokal). Unit ownership menggunakan klien Supabase dengan HTTP mock; tidak diklaim sebagai hasil DB/cloud.
- Build production lokal: PASS; kelima trace wajib PASS; audit bundle 568 file bersih (credential pengganti khusus build, bukan secret cloud). Rilis hosted dicatat terpisah setelah dijalankan.

Tidak ada dependency aplikasi baru, migration, perubahan Auth, model, prompt, guard AI, approval, budget atau ledger.

## Rilis Preview privat

Target: Vercel `ai-trading-mentor-preview` (`prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4`), Supabase `nsjyakdlrlmhcoliqddo`, Preview terproteksi SSO. Dua env baru hanya pada Preview: flag display dan daftar UUID owner. Jangan mengubah env AI/live, signup atau Production.

Smoke dengan sesi owner: muat chart → lihat historical/source/snapshot → ringkas/buka → Detail → Workspace/Hub → reload → chart + keyboard Safari. Tidak mengirim pertanyaan chart ke AI. Read-only/muat fixture tidak memanggil provider atau menambah ledger AI.

Rollback: matikan `MENTOR_HISTORICAL_PREVIEW_ENABLED` pada Preview lalu redeploy, atau kembali ke deployment M3 source e988ed7. Snapshot yang telah dibuat tidak perlu dihapus; izin read/create selanjutnya kembali tertutup. Tidak ada rollback DB/Auth.

## Hasil rilis dan handoff

- Source implementasi `8ac2203a574e80a31ad2dbf43d027b5a0dfb7a07`; paket rilis identik source commit `944339c2dc7678751b7fe97851103defb37d8a7c`, branch `codex/private-preview-historical-chart`, draft PR https://github.com/Viqahh/ai-trading-mentor/pull/1. Default branch tidak diubah.
- Owner mengonfirmasi ulang rilis Preview dengan syarat aman dan dapat digunakan. Dokumentasi API Vercel mengonfirmasi target yang dihilangkan berarti Preview, sedangkan staging memasang alias staging: https://vercel.com/docs/rest-api/deployments/create-a-new-deployment. Percobaan awal yang ditolak pemeriksaan otomatis tidak dianggap berhasil; permintaan baru disetujui setelah target diverifikasi.
- Deployment READY: `dpl_3s2Tn6kp3idNynqYLHTdufX8rt5w`, https://ai-trading-mentor-preview-j4ui7a71k-viqahhs-projects.vercel.app. API mengembalikan target null (Preview), project benar, alias kosong; SSO tetap aktif. Metadata region deployment menunjukkan iad1 (M3 sin1); source vercel.json tetap meminta sin1. Tidak mengubah setting region project.
- Paket 140 file runtime dikirim langsung tanpa gitSource/gitMetadata; cocok dengan blob source commit rilis. Modul historical-access yang diunggah dibaca kembali dari Vercel dan cocok. File .env, docs, tests, e2e, hasil eval/private, fixtures/real dan raw tidak dikirim.
- Build hosted PASS; kelima trace wajib PASS; audit bundle 7 nilai secret / 737 file, nihil. Build lokal Preview simulasi juga PASS (audit 569 file, credential pengganti).
- Dua env display sekarang berlaku untuk Preview project ini, tanpa filter branch agar deployment berkas menerima konfigurasi. Flag true; daftar akun hanya UUID owner yang sudah tercatat. Ini izin display saja; tidak mengubah env AI/live/Production, Auth, signup, DB, model, prompt, approval atau budget.
- HTTP melalui konektor Vercel: login 200; Workspace dan Hub tanpa sesi aplikasi kembali ke form login; GET snapshot tanpa sesi 401. Tidak melewati autentikasi aplikasi.
- Percobaan Git `dpl_56xp9cAtXYTx5Lf2SZFm7yanyv3F` dibatalkan saat BUILDING karena otomatis membuat alias branch. Alias baru `ai-trading-mentor-preview-git-codex-pri-4e9368-viqahhs-projects.vercel.app` masih tercatat pada deployment CANCELED; konektor tidak menyediakan penghapusan alias. Tidak ada alias existing/Production yang dipindahkan. Deployment READY dari berkas tidak memiliki alias.
- Deployment M3 `dpl_65hYNyhrdoC1HJGdYnNnazMxyuu9` tetap READY dan URL rollback tetap tersedia.
- Hosted smoke manual: **PASS MENURUT LAPORAN OWNER**. Pada 20 Oktober 2026 owner mengonfirmasi pengujian yang diminta sudah dilakukan kemarin (19 Oktober) dan aman. Konfirmasi mencakup antrean pemeriksaan chart setelah login/desktop dan HP; agent tidak mengamati ulang sesi tersebut. Jenis perangkat, versi OS/browser, ukuran viewport dan bukti terpisah per langkah tidak dicatat. Full-stack DB/E2E lokal tetap NOT_RUN; konfirmasi manual bukan pengganti suite otomatis.
- Cloud ledger/scope tidak dibaca ulang; checkpoint lama bukan hasil rekonsiliasi baru. Tidak ada call model atau pengiriman email oleh agent. AI tidak diaktifkan oleh pekerjaan ini.

Antrean uji manual owner selesai berdasarkan konfirmasi 20 Oktober; tidak perlu meminta owner mengulang langkah yang sama. Berikutnya menyelesaikan DB/full-stack E2E pada stack lokal yang tersedia sebelum merge. Pada HEAD ef1dbd4, GitHub tidak memiliki check runs atau commit statuses; status agregat pending tanpa bukti CI berjalan. Runtime shell lokal Codex tidak tersedia pada sesi pencatatan ini, sehingga tidak menjalankan suite baru atau mengklaim checkout lokal bersih. Draft PR tetap terbuka, belum merge/CLOSED. Tidak ada kode/deploy/cloud baru dalam pencatatan ini. Pilihan ringkas/buka yang persisten dan merek tidak termasuk perubahan ini.

## Gate otomatis DB/E2E (20 Oktober 2026, D-73)

| Run | SHA | Hasil |
| --- | --- | --- |
| [39352350960](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39352350960) | awal | Lint/typecheck, unit 487, DB 99 PASS. E2E 61/62: "TA3 image: keyboard upload" timeout menunggu filechooser (tes ke-46). Build dilewati. |
| [39354163261](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39354163261) | 0e9aea5 | Unit/DB PASS. Pengulangan upload 1/3: dua tes pertama pada server baru gagal sebelum upload (masih di `/login`; tombol chart masih disabled). Baseline/build belum jalan. |
| [39354689861](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39354689861) | 73349c0 | Upload 3/3 PASS. Baseline 61/62: tes pertama (signup) masih menunggu navigasi `/` setelah 5 s. Build dilewati. |
| [39356324276](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39356324276) | **b4a4f2f** | **PASS seluruhnya:** lint, typecheck, unit 487/487, DB 99/99, upload 3/3, baseline **62/62**, build + 5 trace PASS, audit bundle 2 nilai / 1196 file nihil (credential CI lokal sementara). |

**Penyebab terbukti** (log server pada run 39356324276): `GET /` pertama pada `next dev` baru 3,8 s dan 4,3 s, dengan kompilasi Next 3,5 s dan 4,0 s. Saat hangat 84–92 ms (kompilasi 3 ms). Login sampai percakapan siap 5108 ms, melewati jendela `expect` 5 s. Itulah pola kegagalan tes pertama pada run 39354163261 dan 39354689861. Lokal (lebih cepat) tidak mereproduksi: versi tes lama lolos 5/5 hangat dan 3/3 dengan `.next` dihapus.

**Perubahan:** global setup `e2e/warmup.ts` mengunjungi setiap halaman dan route handler sekali lewat request nyata (GET tanpa sesi → 401/405 tanpa data; login dev user A → `/`, `/learn`, `/auth/password`) dan mencetak durasinya. `playwright.config.ts` menampilkan log request server dan menyimpan trace untuk tes gagal; workflow mengunggah `test-results` bila gagal. Tidak ada timeout dinaikkan, sleep, retry, tes dinonaktifkan atau assertion dikurangi; jalur keyboard tetap menunggu filechooser nyata.

**Belum terbukti:** timeout filechooser run 39352350960 terjadi saat server sudah hangat, dan artifact tidak tersimpan waktu itu. Perubahan 73349c0 (tombol enabled + `press("Enter")` pada locator) lolos pada semua run berikutnya (3 pengulangan + 2 baseline), tetapi bukan bukti penyebab. Artifact baru akan menangkapnya bila muncul lagi.

Uji manual owner tidak diulang. Tidak ada deploy, cloud, Auth, AI, approval, budget atau ledger yang berubah. PR #1 tetap draft dan tidak di-merge otomatis.
