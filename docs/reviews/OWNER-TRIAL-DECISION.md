# Paket keputusan — trial app owner gambar dataset (D-67)

**Status: PROPOSED.** Persiapan offline selesai; belum ada API nyata, deploy, migration cloud, perubahan scope/env atau aktivasi.

## Yang diputuskan sekali (deploy + aktivasi + budget)
1. **Deploy** Preview dari commit final batch ini (bukan Production, tanpa alias), sesuai [runbook](../pilot/OWNER-TRIAL-RUNBOOK.md).
2. **Aktivasi** scope `OWNER-TRIAL` untuk akun owner saja (allowlist Preview menggantikan mapping tester lama; tester lama tetap off). Upload bebas tetap tertutup: hanya `clear.png` + 8 gambar dataset `REAL_IMAGE_V1` (R01–R08 PNG final) yang dicocokkan dari hash server.
3. **Budget trial terpisah** (bukan sisa approval eval 602 / USD2.1842294):
   | Flow | HTTP scope | Generation | Attempt worst | USD worst |
   | --- | ---: | ---: | --- | ---: |
   | IMAGE (gambar baru / follow-up gambar) | 48 | 24 | 8 × (2 Sol + 1 Luna) | 0.7520 |
   | TEXT | 40 | 20 | 10 × 2 Luna | 0.0720 |
   | CONFIRM (metadata) | 32 | 16 | 8 × 2 Luna | 0.0576 |
   | **Scope** | **120** | **60** | — | **0.8816 → plafon 0.90** |
   Dari ledger aktual (lokal = cloud) **574 HTTP / USD1.3548981** → approval trial kumulatif **694 HTTP / USD2.2548981**. Ini **izin tambahan 120 HTTP / USD0.90**, bukan pemakaian otomatis sisa eval (28 HTTP / USD0.8293313): plafon kumulatif naik 602 → 694 (+92) HTTP dan USD2.1842294 → USD2.2548981 (+USD0.0706687). Reservasi memakai COUNT allowance USD0.0012 (bukan tarif resmi terverifikasi) dan input worst 12000 token.

   "8 analisis / 10 pertanyaan / 8 konfirmasi" hanya **alokasi attempt worst untuk menghitung cap**, bukan jumlah pesan yang dijamin atau ditegakkan. Yang ditegakkan: HTTP/generation per flow + scope dan biaya. Tanpa repair atau dengan observer cache, pesan bisa lebih banyak; COUNT atau attempt yang gagal tetap memakai jatah. Satu flow bisa tertutup saat attempt worst berikutnya tidak lagi muat, walau kartu masih menunjukkan sisa. Pemakaian terikat satu percakapan.
4. **Data:** gambar dataset yang sudah diizinkan dikirim ke OpenAI dan **disimpan di Supabase Preview** (`mentor_attachments`, observasi, percakapan) — lokasi baru di luar Mac/`evals/private`. Retensi: Draft kedaluwarsa setelah 24 jam, gambar terkirim setelah 30 hari; job pg_cron `mentor-expire-attachments` (tiap jam, menit 17) lalu menghapus draft dan mengosongkan bytes + observasi gambar terkirim — jadi pembersihan terjadi paling lambat sekitar satu jam setelah kedaluwarsa, bukan tepat pada detiknya. Teks percakapan dan ref (id gambar/label di riwayat) tetap sampai dihapus; salinan di cadangan database Supabase mengikuti siklus backup Supabase dan tidak ikut terhapus oleh job ini. Job cloud sudah diverifikasi aktif dan sehat (lihat runbook, bagian Data). Izin dataset sebelumnya menyebut penyimpanan privat di Mac; penyimpanan cloud Preview ini perlu disetujui eksplisit.

## Bukti kesiapan (offline)
- Permit: varian approval `REAL_IMAGE_APP_TRIAL` (hanya loader app; eval dan sintetis menolak; approval eval tidak pernah dipakai app). Proposal `evals/proposals/openai-approval-owner-trial.proposed.json` = NOT_APPROVED.
- 8 hash dataset = hash server `processImage` = hash file = hash manifest beku `887e982d…` (stabil saat diproses ulang).
- Alur lengkap teruji dengan provider tiruan: DB pipeline (permit preview asli + SDK fetch-mock + budget Postgres) dan E2E UI; lihat [D-67 / laporan batch](OWNER-TRIAL-PREP.md).

## Batas trial
Lima sampel eval kualitatif + trial owner bukan full qualification PASS; multi-panel bergantung `needs_clarification` observer; observer dapat salah jenis label (tidak bisa jadi harga terkonfirmasi); kepatuhan "satu pertanyaan" kadang perlu repair; harga dari gambar dataset tidak pernah dikonfirmasi. Tidak ada Production, tester lain, atau upload gambar bebas.
