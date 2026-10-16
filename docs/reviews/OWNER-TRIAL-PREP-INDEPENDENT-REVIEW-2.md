# Review independen persiapan OWNER-TRIAL

## Resolusi final — 7cbc498 (16 Oktober 2026)

**CLOSED offline; siap untuk satu keputusan owner deploy + aktivasi + budget + penyimpanan Preview.** Tidak ada perubahan kode tambahan yang saya minta.

Saya membaca diff commit 7cbc4982537d103fe04894ec903ca8a926afc904. F1 sudah dipindahkan ke path missing sementara; test path aktif kini menerima ketidakhadiran maupun approval app-trial yang sah. Saya mengulang dua test yang diubah: keduanya lolos saat approval aktif sintetis ada, dan keduanya lolos setelah file itu dipindahkan sementara — **4 pemeriksaan lifecycle lolos**. Loader/permit tidak dilonggarkan; perbaikan produksi hanya teks ketentuan, proposal dan dokumentasi. Lima belas test permit/hash/budget dari audit sebelumnya tetap menjadi dasar karena source permit/loader tidak berubah.

Claude mencatat hasil SELECT cron cloud di runbook: job active pada menit 17 tiap jam, 43 run tanpa gagal, run terakhir 16 Oktober 01:17 UTC, serta body fungsi cocok source. Saya memverifikasi catatan dan langkah pemeriksaan ulang pra-aktivasi yang ditambahkan; **saya tidak menjalankan query cloud sendiri**.

Keterangan budget sudah membedakan alokasi worst dari jumlah pesan aktual; TA6 dikelompokkan per milestone. Retensi UI menjelaskan kedaluwarsa dan pembersihan berkala serta cadangan. Klaim sekitar satu jam adalah ekspektasi saat scheduler berjalan sehat; fungsi cleanup juga melewati attachment yang sedang dipakai turn aktif, sehingga itu bukan jaminan penghapusan mutlak pada detik/jam tertentu.

Rekomendasi: setujui trial bila owner menerima tambahan cap 120 HTTP/60 generation/USD0.90 serta penyimpanan dataset di Supabase Preview. Tetap satu akun/satu percakapan, clear + delapan hash, tanpa upload bebas/Production. Sebelum aktivasi, cek ulang ledger dan cron sesuai runbook. **Rekonsiliasi harus cocok dengan checkpoint yang disetujui; bila ada selisih, berhenti dan laporkan, jangan menaikkan plafon otomatis dengan rumus checkpoint baru + allowance.** Plafon paket ini 694 HTTP/USD2.2548981 dari checkpoint 574/USD1.3548981.

Tidak ada API/COUNT, cloud write, deploy, aktivasi atau persetujuan biaya oleh Codex. Isi awal berikut dipertahankan sebagai riwayat temuan yang sudah ditutup.

Codex (AI) · 16 Oktober 2026 · commit 1a83fc681773218283eda8e2574445af2ecc7636 dan 3c22bec5ed3d0fdaf10dab9565c4f6620b7bd8ca

**Verdict: implementasi permit/hash layak untuk trial privat; satu cacat test lifecycle perlu dibenahi dan checklist retensi cloud perlu diverifikasi sebelum keputusan aktivasi final. Tidak ada perbaikan prompt, model, observer atau validator yang diminta. Selesaikan seluruh tindak lanjut dalam satu batch, tanpa API model/deploy/aktivasi atau approval per butir.**

## Pemeriksaan langsung

Saya membaca kedua diff commit, source permit local-live.ts, schema/loader approval di openai-budget.ts, UI yang berubah, proposal JSON, unit test, DB pipeline test, E2E diff, konfigurasi trace/postbuild, paket keputusan, runbook dan TA6. Saya juga membaca migration pilot_scopes dan fungsi cleanup attachment yang dirujuk runbook.

Saya menjalankan **15 test independen terisolasi, semuanya lolos**, memakai source permit, loader/budget dan helper image aktual. SDK OpenAI diganti boundary yang menolak HTTP; hasil state DB di-stub. Yang diuji:

- proposal NOT_APPROVED ditolak; approval trial valid hanya diterima loader app, tidak diterima eval/sintetis;
- delapan hash dataset benar-benar cocok setelah processImage pada PNG privat yang sudah tersedia, dan seluruhnya tetap tidak price-confirmable;
- access owner mendapat clear + delapan hash dan sisa jatah bersama yang benar;
- akun lain dan hash asing ditolak; hash sah diterima untuk membuat provider tanpa request;
- consent, kill switch dan binding percakapan diperiksa;
- batas scope HTTP, generation, flow, total request, total biaya dan biaya scope menolak sebelum provider dikirim;
- perhitungan biaya dan total kumulatif cocok.

Saya tidak mengulang 444 unit penuh, DB 85, E2E 42, build 5 trace atau pengecekan 16 trace hasil Mac. SDK fetch-mock dan atomic Postgres merupakan bukti suite Claude, bukan hal yang dieksekusi ulang audit ini. Tidak ada API/COUNT, cloud write, deploy atau push repo oleh Codex.

## F1 — test menganggap approval aktif harus selamanya tidak ada

**P2, test lifecycle; bukan celah keamanan permit.**

Lokasi: tests/unit/owner-trial.test.ts, test pertama, assertion loadAppApproval(TRIAL_APPROVAL_PATH).reason harus berisi “NOT_APPROVED … tidak ada”.

Runbook yang sah justru membuat dan meng-commit evals/openai-approval-owner-trial.json setelah keputusan owner. Saat itu loader mengembalikan approval valid dan reason null, sehingga unit test ini gagal pada keadaan yang disengaja.

Saya mereproduksinya pada source test yang sama:

1. Approval aktif belum ada: test pertama lolos.
2. Buat approval valid sintetis di path aktif dalam workspace audit (bukan repo/cloud/live): test pertama gagal dengan .toMatch() expects a string, got object, karena reason null.

**Perbaikan minimum:** uji file hilang dengan path sementara yang memang tidak dibuat. Tetap pertahankan test penolakan proposal dan test penerimaan approval trial yang valid. Jangan melemahkan loader atau guard agar assertion lolos; jangan menjadikan absennya approval aktif sebagai invarian unit test permanen. Tidak perlu menambah pipeline atau desain approval baru.

## Verifikasi retensi — wajib sebelum menjanjikan “otomatis”

Source mendukung retention: migration 20261014000002_pilot_scopes.sql menjadwalkan mentor-expire-attachments pada menit 17 setiap jam bila pg_cron tersedia. Fungsi mentor_expire_attachments menghapus DRAFT kedaluwarsa dan, untuk SENT kedaluwarsa, menandai EXPIRED, mengosongkan bytes serta menghapus observation terkait; gambar dengan turn PENDING dan lease hidup dilewati. Riwayat percakapan tetap ada.

Tetapi migration bersifat kondisional; membaca source bukan bukti job cloud aktif atau berhasil. Audit ini tidak membaca cloud.

Dalam batch yang sama, Claude perlu memeriksa secara read-only pada project preview nsjyakdlrlmhcoliqddo: job ada, active, schedule/command benar, serta hasil run terakhir bila tersedia. Catat hasil aktual dalam runbook. Tambahkan pemeriksaan ini sebelum aktivasi. Jika job tidak ada/tidak sehat, laporkan faktanya dan masukkan koreksinya dalam paket keputusan yang sama; jangan menjanjikan cleanup otomatis berdasarkan source saja.

Teks retensi lebih tepat: draft kedaluwarsa setelah 24 jam, SENT setelah 30 hari, bytes dibersihkan oleh job berkala sesudahnya. Penghapusan gambar tidak sama dengan menghapus seluruh teks/ref pada riwayat atau cadangan database. Tidak perlu membangun sistem retensi baru bila scheduler yang ada sudah sehat.

## Budget — hitungan benar, persetujuan baru tetap diperlukan

| Flow | HTTP cap | Generation | Alokasi untuk reservasi worst | USD worst |
| --- | ---: | ---: | --- | ---: |
| IMAGE | 48 | 24 | 8 × (2 Sol + 1 Luna) | 0.7520 |
| TEXT | 40 | 20 | 10 × 2 Luna | 0.0720 |
| CONFIRM | 32 | 16 | 8 × 2 Luna | 0.0576 |
| Total | 120 | 60 | — | 0.8816 |

Plafon scope USD0.90 masuk akal sebagai maksimum trial owner, bukan target yang harus dihabiskan. Dari checkpoint 574/USD1.3548981, plafon approval baru menjadi 694/USD2.2548981. Ini **tambahan izin 120 HTTP/USD0.90**, bukan memakai otomatis sisa izin eval 28 HTTP/USD0.8293313. Batas request naik dari 602 menjadi 694 (+92), dan batas biaya dari USD2.1842294 menjadi USD2.2548981 (+USD0.0706687); tetap harus disetujui eksplisit.

Perjelas tabel keputusan: “8 analisis”, “10 pertanyaan” dan “8 konfirmasi” adalah alokasi attempt worst untuk perhitungan, **bukan jumlah pesan maksimum yang ditegakkan**. Implementasi menghitung HTTP/generation aktual. Bila jawaban tidak memerlukan repair atau observer memakai cache, user dapat mengirim lebih banyak pesan sebelum cap; bila COUNT gagal, jatah juga terpakai. Tidak perlu membuat counter pesan tambahan.

Pemakaian tetap terikat satu percakapan. Flow bisa ditutup ketika worst attempt berikutnya tidak lagi muat meski kartu masih memperlihatkan sisa request/biaya.

## Hal yang benar dan perlu dipertahankan

- Approval REAL_IMAGE_APP_TRIAL terpisah dari REAL_IMAGE_EVAL; scope OWNER-TRIAL memakai file approval sendiri.
- Gambar ditentukan dari hash server, tidak dari nama file/flag client.
- Gambar dataset tetap kualitatif; clear mempertahankan perilaku lama.
- Gambar privat tidak perlu masuk Git/bundle: approval hanya memuat hash, owner mengunggah PNG final dari Mac.
- Consent, model guard, budget atomik, kill switch dan binding percakapan memakai mekanisme lama.
- Tidak ada alasan untuk mengulang eval lima kasus atau menambah prompt.

## Handoff — satu batch penutupan persiapan

1. Benahi F1 dengan path sementara; cek test pada kondisi approval aktif tidak ada maupun valid. Jangan membuat approval live sebelum keputusan owner.
2. Periksa job retention cloud secara read-only dan masukkan hasil serta pengecekannya ke runbook; koreksi ketepatan kata “otomatis”/jadwal cleanup.
3. Perjelas budget sebagai cap HTTP/generation, bukan kuota jumlah pesan yang pasti.
4. TA6 tetap PLANNING. Ubah penutup “setiap butir … keputusan owner” menjadi checklist internal per butir dengan keputusan owner per milestone, mengikuti permintaan owner agar pekerjaan tidak dipecah terlalu kecil.
5. Jalankan test yang relevan dengan koreksi ini, lint/typecheck bila test berubah; tidak perlu mengulang DB/E2E/core yang tidak berubah tanpa alasan baru. Gunakan gate commit yang benar-benar memblokir; commit/push tanpa force.

Laporan akhir satu paket: SHA final, hasil test, status cron aktual, budget/data retention yang akan disetujui, dan kesiapan deploy/aktivasi Preview owner saja. Tidak ada API nyata, deploy, aktivasi scope, pemakaian sisa eval, atau perluasan ke tester/Production dalam batch koreksi ini.
