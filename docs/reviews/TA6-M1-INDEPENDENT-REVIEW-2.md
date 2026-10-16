# TA6 M1 — review independen Codex

## Resolusi review ulang — ab9761d, 17 Oktober 2026

**Status terbaru: F1, F2, F3 CLOSED OFFLINE** pada **ab9761dc1c2cf32d8c5bbe336cadf4329ca508c0**. Tidak ditemukan blocker baru pada jalur koreksi yang diperiksa. Temuan 9095e42 di bawah dipertahankan sebagai histori, bukan pekerjaan yang harus diulang.

Saya membaca migration additive baru, limiter/scale, logger, shared handler dan pemanggilnya, perubahan regression DB/unit, serta runbook rollback. Saya menerapkan migration asli M1 lalu migration perbaikannya, tanpa perubahan, pada PostgreSQL PGlite sementara. Harness memakai body TypeScript final dan shared handler asli. **31 pemeriksaan independen lolos**:

### F1 — CLOSED
- Penyerang A: **enam OK, 54 RATE_LIMITED** dalam window sama.
- Counter admission IP dan global hanya **enam**; counter user yang menolak tetap mencatat retry.
- Akun B di IP berbeda dan akun C di IP yang sama **keduanya OK**; global menjadi delapan setelah keduanya.
- Gate jam/IP/global tetap menolak ketika penuh. Ketika scope yang lebih luas menolak, kenaikan scope lebih sempit di-undo. Scope yang lebih luas dari titik penolakan tidak disentuh.
- RPC versi baru tetap ditolak 42501 untuk anon dan authenticated.
- Signature dipertahankan; migration lama tidak diubah. SQL baru mempertahankan lock upsert sepanjang transaksi. Saya tidak menyatakan PGlite satu proses ini membuktikan race multi-connection native PostgreSQL; 30 request paralel dan load HTTP tetap bukti yang dilaporkan Claude.

### F2 — CLOSED
- Error PostgreSQL asli 22P02 dengan nilai privat pendek, error multiline/nested, nama/kode palsu dan thrown string tidak lagi memasukkan nilai privat ke log.
- Field yang muncul tepat **event, request_id, op, error_class, sqlstate**. SQLSTATE sah tetap dicatat; kelas/kode palsu tidak diloloskan.
- Tidak ada raw message/detail/body/prompt dan tidak ada penambahan regex untuk mengejar contoh tertentu.
- Handler dan service memakai label operasi tetap; wrapper RPC membawa sqlstate untuk metadata aman.

### F3 — CLOSED
- Production dengan skala **1000 maupun Infinity**, test provider on/off, tetap mendapat skala satu.
- Shared handler production benar-benar mengirim batas **6/60/60**, bukan hanya helper yang diuji.
- Dev tanpa flag test tidak bisa memperbesar batas.
- Infinity/NaN/nol/negatif/teks tidak valid ditolak menjadi skala satu pada test lokal.
- Server test lokal eksplisit tetap dapat memakai skala 1000 untuk E2E.

### Runbook dan batas bukti
Rollback sekarang menjelaskan trigger database tidak ikut hilang saat kode di-rollback; urutan menonaktifkan trigger, redeploy pra-M1, dan memverifikasi state ditulis eksplisit dengan live tetap off. Itu menyelesaikan catatan operasional review.

Suite penuh **466 unit / 97 DB / 43 E2E**, build/audit secret dan load test 35 turn diterima berasal dari pemeriksaan Claude; saya tidak menjalankan ulang semuanya. Hasil lokal tidak menjamin kapasitas Vercel/Supabase cloud atau bahwa tak ada celah keamanan lain. Gangguan test dari counter global bersama merupakan keterbatasan isolasi test yang sudah dicatat, bukan alasan mengubah counter production menjadi per-test/per-deployment.

**Status D-68 perlu diperbarui pada handoff Claude:** ZIP d68-live-evidence.zip sudah diterima dan diaudit Codex. Dua gambar lolos 114 assertion paket plus pemeriksaan piksel, dan hasil D-68 sekarang ACCEPT WITH LIMITATIONS untuk 14 unit terpilih. Tidak ada kekurangan bukti Q01/Q07 yang masih menghalangi. Catatan OCR/kualitas dan keterbatasan sampel tetap ada. Tidak diperlukan prompt baru atau paid rerun.

### Rekomendasi rilis: satu paket Preview dengan live tetap off

Koreksi ini layak dibawa ke tahap cloud yang diusulkan **setelah persetujuan owner**:
1. Verifikasi project Supabase Preview **nsjyakdlrlmhcoliqddo** dan Vercel **ai-trading-mentor-preview**; scope AI tetap disabled, env live off, allowlist kosong. Baca ulang checkpoint **624 HTTP / committed USD1.4985133**; jika berbeda, jelaskan dan rekonsiliasi sebelum melanjutkan tanpa menambah budget otomatis.
2. Dry-run cloud migrations harus hanya menunjukkan **20261016000001_m1_limits.sql** dan **20261017000001_m1_rate_gate.sql**, berurutan. Terapkan secara additive tanpa reset. Bila ada migration lain/unexpected target, berhenti.
3. Verifikasi read-only fungsi rate gate cocok source final, grant/RLS, trigger slot aktif dengan limit 2/10, dan cron cleanup ada. Jangan menjalankan ulang SQL awal sesudah rate gate sehingga fungsi kembali ke versi lama.
4. Deploy source perbaikan **ab9761d** ke **Preview**, tanpa --prod/alias Production, AI off, allowlist kosong dan tanpa env rate scale. Jika hanya ada commit dokumentasi sesudahnya, catat SHA deploy aktual dan pastikan source aplikasi sama dengan yang direview.
5. Verifikasi target/READY/proteksi, trace dan audit nilai secret, login/GET/POST, serta 429/Retry-After memakai burst yang dibatasi dan dibersihkan pengaruh counternya. Verifikasi jalur turn ditolak karena live off dan ledger AI tidak bertambah. Tidak membuat sesi owner melalui admin API atau meminta password lewat chat.
6. Baca dan catat konfigurasi rate limit Supabase Auth cloud. M1 bukan persetujuan membuka signup; perubahan Auth/account UX tetap paket M2.
7. Laporkan satu hasil rilis + rollback siap pakai. AI, signup publik, Production dan M2/M3 tetap off/belum dimulai kecuali ada keputusan terpisah.

Tidak ada paid API, query cloud, migration cloud, deploy, atau perubahan approval/ledger selama review independen ini. **CLOSED offline bukan izin aktivasi AI dan bukan sertifikat keamanan publik.**

---

## Review awal 9095e42 (historis)


Commit: **9095e42a360bf07519c6b3480764cda624134a54**
Tanggal: **17 Oktober 2026 (Asia/Jakarta)**
Verdict: **REQUEST CHANGES sebelum migration cloud atau deploy.** Tiga temuan terkonfirmasi: satu P1 dan dua P2. Tidak diperlukan paid API, rerun D-68, perubahan model/prompt, atau fondasi baru.

## Ruang lingkup dan bukti aktual

Saya membaca migration, limiter, shared handler, pemetaan RPC/error, logger, scanner bundle, test DB/unit, perubahan route, load-test script, dan runbook hasil. Saya menerapkan **migration M1 asli tanpa diubah** pada PostgreSQL PGlite sementara dengan tabel dasar turn minimal dan role browser untuk menguji fungsi baru.

Harness independen memakai body TypeScript asli rateKeys/rateCheck/route/logError dan safeErrorDetail yang tidak berubah. Ada 14 pemeriksaan terarah: tiga temuan di bawah direproduksi, kasus limiter satu key dan redaksi pola lama tetap bekerja, serta role anon/authenticated ditolak 42501 pada dua tabel baru dan rate RPC. Pemeriksaan yang berhasil mereproduksi bug **bukan berarti bug sudah ditutup**.

Scanner bundle juga diuji independen pada output build sintetis kecil: tanpa nilai rahasia exit 0; setelah nilai sintetis disisipkan exit 1; setelah dibersihkan exit 0; nilainya tidak dicetak. Tidak menjalankan build aplikasi penuh lagi.

Saya tidak mengulang suite 465 unit/94 DB/43 E2E, load test HTTP 25 user, pemeriksaan 13 tabel/14 RPC dengan JWT, atau parallel claims pada native Postgres. Itu masih hasil yang dilaporkan Claude. PGlite ini tidak dipakai sebagai bukti kapasitas cloud atau race multi-connection. Tidak ada query cloud, paid call, deploy, migration cloud atau push dari Codex.

## F1 — P1: request yang ditolak per user menghabiskan jatah global untuk user lain

Lokasi:
- `supabase/migrations/20261016000001_m1_limits.sql`: loop mentor_rate_hit.
- `src/mentor/core/rate-limit.ts`: rule turn berurutan user-menit, user-jam, IP, global.

Fungsi tetap melakukan upsert semua rule setelah menemukan pelanggaran rule user. Karena itu percobaan yang tidak pernah lolos admission user tetap menambah counter IP dan global.

**Reproducer pada SQL asli dan rateCheck asli, satu window yang sama:**
1. Akun A, IP X, mengirim 60 request.
2. Hanya enam mendapat OK; 54 sudah ditolak oleh batas user.
3. Counter global tetap mencapai **60**, bukan enam.
4. Akun B yang belum pernah mengirim, dengan **IP Y berbeda**, mendapat RATE_LIMITED akibat counter global.

Tidak perlu multi-account, beban besar, atau habis budget AI untuk menutup jalur turn bagi user lain. Test saat ini menguji satu key saja, sehingga tidak melihat interaksi antar-scope ini.

**Perbaikan minimum:**
- Penolakan pada scope sempit (user/IP) tidak boleh menghabiskan admission scope yang lebih luas dan memblokir user tak terkait.
- Bisa menggunakan urutan rule yang sudah ada sebagai gate, dengan penghentian sebelum pembaruan counter scope lebih luas ketika scope sebelumnya sudah menolak. Jika memilih desain atomik lain, pertahankan batas paralel dan hindari pemisahan check-then-increment yang berlomba.
- Penolakan boleh tercatat pada scope penyebab/telemetri; jangan mengorbankan jatah bersama hanya untuk menghitung retry user yang sudah ditolak.
- **Migration additive baru** untuk perubahan fungsi; migration M1 sudah diterapkan lokal, jadi jangan mengeditnya secara retroaktif.

**Regression wajib:**
- A: enam OK + 54 ditolak; B dengan IP berbeda masih bisa mengirim.
- User satu IP tidak kehilangan jatah IP hanya karena akun lain pada IP itu sudah melewati batas user.
- Batas jam, IP dan global tetap menolak ketika scope tersebut benar-benar penuh.
- Permintaan paralel tetap tidak melewati batas; tidak ada kuota/claim/provider saat ditolak.

## F2 — P2: logger masih menyimpan nilai privat yang tidak cocok pola redaksi

Lokasi: `src/mentor/core/log.ts`.

Logger masih mengirim free-form error.message ke safeErrorDetail setelah dua pola khusus (Failing row contains/Key) dan email dibersihkan. safeErrorDetail adalah redactor key/token/blob; itu bukan pengenal seluruh isi privat.

**Reproducer dengan error PostgreSQL asli:**
- Query sementara mencoba cast nilai sintetis pendek `PRIVATE_LESSON_731` menjadi integer.
- PostgreSQL menghasilkan SQLSTATE **22P02**, dengan nilai itu di message.
- logError mencatat nilai tersebut dalam field **detail**.
- Tidak ada email, prefix key, atau token panjang, sehingga seluruh regex redaksi dilewati.

Ini bukti celah formatter logging; bukan bukti data user nyata telah bocor di cloud atau attacker bisa membaca log. Namun klaim umum “isi database tidak masuk log” belum terpenuhi.

**Perbaikan minimum:**
- Gunakan field yang diizinkan secara eksplisit: request_id, event, kelas/kode yang diketahui, SQLSTATE tervalidasi, dan label operasi yang ditetapkan server.
- **Jangan kirim raw error.message/detail/body/prompt** ke log runtime umum. Jangan menyelesaikannya dengan menambah regex untuk setiap contoh.
- Pertahankan error HTTP generik; observability tetap melalui ID korelasi dan kode aman.
- Uji error DB dengan nilai pendek tanpa pola khas, error multiline/nested, serta nama/kode error tidak tepercaya. Teks privat harus hilang, metadata aman tetap ada.

Acuan primer: [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html), terutama data yang perlu dikecualikan dari log.

## F3 — P2: pengali test dapat melemahkan limiter production

Lokasi: `src/app/api/mentor/handler.ts`, `Number(process.env.MENTOR_RATE_SCALE) || 1`.

Komentar menyebut pengali hanya untuk test server, tetapi tidak ada fence NODE_ENV atau test provider.

**Reproducer dengan shared handler asli:**
- NODE_ENV=production.
- MENTOR_TEST_PROVIDER tidak diaktifkan.
- MENTOR_RATE_SCALE=1000.
- Rule user turn yang dikirim ke RPC mempunyai max **6000/menit**, menggantikan enam.

Pengali ini tidak berasal dari request client. Risikonya adalah salah konfigurasi deployment/test env, bukan bypass HTTP langsung. Runbook menyatakan env ini harus tidak ada, tetapi janji “test-only” perlu ditegakkan kode.

**Perbaikan minimum:**
- Production harus selalu memakai skala satu, terlepas dari variabel tersebut.
- Skala hanya diterima dalam mode test lokal yang eksplisit, mengikuti fence provider tiruan yang sudah ada.
- Validasi nilai harus finite dan positif; nilai tidak valid tidak boleh melemahkan batas.
- Regression memakai production + test provider off + skala 1000/Infinity, lalu membuktikan batas tetap normal. Test lokal yang memang diizinkan tetap dapat memakai skala untuk E2E.

Tidak perlu layanan atau abstraksi konfigurasi baru.

## Bagian yang sudah masuk akal dan perlu dipertahankan

- State counter dan slot ada di DB, dengan namespace global bersama; tidak bergantung cache memori function.
- Slot memakai lock transaksi project-wide sebelum count, bukan hanya menyebut transaksi tanpa serialisasi.
- Role browser tidak diberi akses ke tabel/RPC baru; test JWT yang mewajibkan 42501 lebih bermakna daripada menerima error apa pun.
- Budget sebelum HTTP, idempotensi, lease/fencing, kuota dan same-origin tetap dipertahankan.
- Store limiter gagal: jalur mahal fail-closed dan read mempunyai jalur error terkontrol.
- Scanner memeriksa nilai, bukan sekadar nama env, dan probe suntikan nilainya benar-benar ditangkap.
- Load test menyebut next dev/provider tiruan secara jujur. Angka itu bukan throughput production.

Catatan: PGlite/role check independen saya hanya menutup dua tabel dan rate RPC baru. Jangan mengganti bukti JWT/full DB Claude dengan klaim bahwa saya telah mengulang semuanya.

## Runbook rilis dan rollback

Tunda paket rilis sampai F1–F3 ditutup offline.

Pada revisi runbook, nyatakan eksplisit bahwa **rollback kode tidak menghapus trigger database**. Kode lama sebelum M1 tidak memetakan exception slot menjadi RATE_LIMITED. Tentukan urutan rollback aplikasi/trigger yang konsisten, dengan live tetap off, kemudian verifikasi. Menonaktifkan trigger sendiri juga tidak menghapus limiter HTTP. Jangan memakai kalimat bahwa seluruh migration “tidak mengganggu kode lama” tanpa menyebut efek trigger ini.

Ini perapian operasional dalam batch koreksi yang sama, bukan alasan membuat fase baru atau menjalankan cloud sekarang.

## Bukti gambar D-68 masih terpisah

Laporan menyebut ZIP yang sudah tersedia: `evals/private/d68-live-evidence.zip` (SHA dimulai 32bc7fe8), tetapi ZIP tersebut belum ikut pesan ini. Tidak perlu dibangun ulang.

Dua unit yang diperlukan masih:
- Q01 `57a5fa07-76c3-4f66-b27a-42ffaad71d6d-Q01_1.json`, SHA256 **7d38f712353dce77fac2946bfbb0bd8d2bad9ae05d4254c51767d7f75dbc384d**.
- Q07 `2a7b7b90-c399-4ac5-9fbe-793530b7143c-Q07_1.json`, SHA256 **842df1e8d4ed9c3b27619cfe723245a95caadf8614b558fa2846ae613a2fb6aa**.

Audit dua output ini dapat berjalan saat Claude mengoreksi M1. Jangan menyatakan grounding profil baru sudah diperiksa Codex sebelum bytes tersebut dibaca.

## Satu batch koreksi yang direkomendasikan

1. Perbaiki F1–F3 secara offline, dengan migration additive baru dan regression yang benar-benar gagal pada 9095e42.
2. Perjelas rollback dalam runbook yang sama.
3. Jalankan checks relevan pada source final: lint/typecheck/unit, DB, build+scanner, E2E dan satu load test terarah yang mencakup penolakan lintas-scope.
4. Pertahankan prompt, model, guard, approval, budget dan ledger historis. Migration hanya lokal tanpa reset; tidak ada paid API, cloud write, deploy, signup atau aktivasi.
5. Commit dan push tanpa force, kemudian serahkan satu hasil koreksi dan paket rilis yang diperbarui. Tidak perlu keputusan owner per endpoint.

**Batas verdict:** tiga temuan ini perlu ditutup sebelum rilis yang diusulkan. Review ini bukan audit penetrasi menyeluruh atau jaminan tidak ada celah lain.
