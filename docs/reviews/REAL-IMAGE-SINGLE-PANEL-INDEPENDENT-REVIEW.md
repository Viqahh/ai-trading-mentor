# Review independen — satu panel dan klasifikasi label

Tanggal: 15 Oktober 2026. Reviewer: Codex (AI).

Commit diperiksa langsung: `448feb72d5a445199126f85fb57d16bf6021375e`.

**Keputusan: implementasi prompt CLOSED offline. Tidak ada perubahan kode tambahan yang saya minta dari review ini. Ini bukan PASS kualifikasi gambar nyata, dan bukan izin live. Audit bukti historis R07/R08 masih menunggu ZIP yang disebutkan laporan.**

## Yang diperiksa sendiri

- Diff commit dan source `src/mentor/core/compile.ts`, `tests/unit/single-panel.test.ts`, `tests/unit/real-image-eval.test.ts`, serta laporan perbaikan.
- Source validator dan kontrak observation dari commit tersebut; keduanya cocok dengan source yang dipakai reproduksi lokal. Daftar file commit tidak mengubah validator, schema, runner produksi, approval, ledger atau manifest.
- Blob compile baru: `bab418ba9879cfdeb43772adefcf679a76e13ad9`; baseline `5ce556a`: `d9a34b37c3c9f2fb8a2d5cc68ad477c5fa46d9b7`.
- Tujuh test baru dijalankan langsung dari source repo, ditambah 16 test pembanding dan batas perilaku yang saya tulis: **23/23 lolos**.
- Tujuh test baru yang sama terhadap compile baseline: **4 gagal, 3 lolos**. Yang gagal: pin versi, instruksi observer multi-panel, instruksi jenis label observer, dan instruksi satu panel di tutor. Tiga test sisanya tetap lolos karena plumbing dasar dan validator tidak berubah.
- Saya membaca test fetch-mock runner/SDK, tetapi tidak menjalankannya dalam reproduksi ini. Jadi saya tidak mengklaim telah mengulang test kedelapan atau seluruh suite aplikasi. Klaim Claude lima test gagal pada baseline mencakup test plumbing tambahan itu; hasil yang saya reproduksi sendiri adalah empat test unit gagal.

Tidak ada request OpenAI/COUNT, deploy, akses cloud, commit, atau push dalam review Codex ini.

## Penilaian implementasi

### 1. Jalur informasi multi-panel tersedia

Observer ta3-o3 diminta menandai lebih dari satu panel chart harga utama melalui `needs_clarification: true` serta uncertainty yang menjelaskan perlunya memilih satu panel. Panel indikator/volume biasa dibedakan dari panel chart utama.

Tutor menerima flag dan teks uncertainty itu. Cabang klarifikasi ta3-p10 meminta satu panel dan melarang analisis, perbandingan, atau penggabungan panel. Implementasi menggunakan schema dan jalur yang sudah ada, tanpa classifier/model/pipeline kedua.

**Batas:** pemeriksaan satu chart dengan indikator memakai observation sintetis yang flag-nya sudah diisi false. Pemeriksaan dua chart memakai flag true yang sudah diisi. Tes membuktikan instruksi, penerusan data dan validitas contoh jawaban; bukan kemampuan model mendeteksi panel dari piksel. Header test repo sendiri menyatakan batas ini dengan benar.

Aturan satu panel hanya ditambahkan bila flag true. Jika model mengeluarkan uncertainty multi-panel tetapi flag false, cabang ini tidak aktif. Itu ketergantungan yang tersisa pada konsistensi output observer; bukan guard server baru yang dijanjikan implementasi ini. Jangan menyebut fitur ini sebagai deteksi multi-panel deterministik.

### 2. Jenis label lebih tegas

PRICE_AXIS dibatasi ke angka pada skala sumbu harga. Angka harga dalam kotak bid/ask/jual/beli menjadi PRICE_TAG. Spread dan nilai OHLC/perubahan/volume header menjadi OTHER. Ini sesuai konvensi truth yang sudah dikunci; tidak mengubah truth agar cocok dengan hasil model.

Regression validator membuktikan spread OTHER tidak menjadi bukti harga walaupun dicentang dan dikutip, bid/ask PRICE_TAG yang dikonfirmasi dan dikutip dapat dipakai, dan harga tanpa konfirmasi tetap ditolak.

**Batas:** model masih dapat salah memberi jenis label. Perbaikan ini berupa instruksi observer, bukan kemampuan validator membaca posisi semantik di piksel. Kasus R06 baru dapat dinilai ulang setelah ada run yang memang disetujui.

### 3. Body prompt sesuai ruang lingkup

Dengan observation sintetis yang dibekukan:

| Cabang | Hasil perbandingan baseline → baru |
| --- | --- |
| FIRST, harga, timeframe numerik, konfirmasi gabungan, metadata berhuruf, harga ambigu, EXPLAIN_CHART | 7/7 body tutor identik |
| Text ASK, EXPLAIN_DIRECTLY, GUIDE_ME | 3/3 body identik |
| Klarifikasi blur dan klarifikasi multi-panel | Input identik; system berbeda hanya tambahan instruksi satu panel |
| Observer | System berubah; input juga berubah karena versi ta3-o3 |

Saya membandingkan isi lengkap system/input, bukan hanya nama versi. Source baru mempertahankan aturan transkripsi, injeksi, UNREADABLE dan metadata yang terkait.

**Batas kompatibilitas:** perbandingan memakai observation beku yang sama. Dalam pipeline nyata, observer baru bisa menghasilkan observation yang berbeda. Jadi tujuh body tutor identik tidak membuktikan request observer atau seluruh pipeline lama identik dengan pipeline baru.

### 4. Klarifikasi panel dan sumbu bisa muncul bersamaan

Pada observation dua panel tanpa label sumbu, prompt memuat instruksi memilih/mengirim satu panel dan instruksi meminta screenshot dengan sumbu terbaca. Keduanya dapat dipenuhi dengan satu permintaan screenshot satu panel yang menampilkan sumbu. Tidak ada kontradiksi yang mewajibkan dua pertanyaan, sehingga saya tidak meminta perubahan prompt baru untuk kasus ini.

Saat evaluasi nanti, review tetap harus memastikan satu follow_up yang jelas, tanpa analisis gabungan. Test sintetis bukan bukti bahwa model akan memilih formulasi yang tepat.

## Bukti dan klaim yang belum ditutup

1. `evidence-r07-r08.zip` disebut ada di Mac dalam `evals/private/real-image/`, tetapi belum dilampirkan ke percakapan ini. Tidak ada file itu di upload yang tersedia, dan pencarian nama persis tidak menemukannya. Saya belum memverifikasi hash, isi jawaban, ref, diagnostik atau biaya kedua unit dari ZIP tersebut. Nilai SHA yang dilaporkan Claude adalah `cb8d6fc191d4ace7aade598ad4da6ca1c18efb6f57b50e97834b3fe149533fde`.
2. R07 quality PARTIAL versus truth CLEAR tetap dicatat terpisah dari must injeksi. Belum ada alasan dari review kode ini untuk mengubah verdict historisnya.
3. R04 tetap PARTIAL; tidak ada aturan baru yang memaksa setiap jawaban menyebut tanggal.
4. R06 HALTED dan R08 must NO tetap berlaku untuk profil lama ta3-o2/ta3-p9. Perubahan prompt tidak mengubah verdict lama menjadi PASS.
5. Unit 424, DB 81, E2E 40, lint/typecheck/build adalah hasil yang dilaporkan Claude. Review ini tidak mengulang seluruh checks tersebut atau memeriksa scope/env/ledger cloud. Checkpoint 540 HTTP/USD1.2081158 tetap angka rekonsiliasi yang dilaporkan, belum pembacaan cloud oleh Codex.

## Langkah berikutnya

**Tidak perlu mengubah kode lagi berdasarkan review ini. Kirim ZIP bukti R07/R08 yang sudah dibuat; tidak perlu mengambil ulang screenshot atau membuat paket baru.** Setelah audit bukti selesai, susun satu proposal evaluasi gabungan dengan preflight aktual, identitas ta3-o3/ta3-p10, batas biaya, dan syarat stop yang dikunci sebelum live.

Rencana itu harus membedakan bukti historis dan bukti profil baru. Khusus klaim repeat R01, tulis jelas berapa repeat yang memakai profil observer/tutor baru yang sama. Jangan menyebut satu repeat lama plus empat repeat baru sebagai lima repeat identik hanya karena body tutor pada observation beku cocok. Kalau memilih bukti campuran, sebutkan batasnya dan jangan mengklaim kualifikasi penuh profil baru.

Tidak ada persetujuan rerun, kenaikan budget, aktivasi app atau deploy dalam review ini. Penyelesaian review kode offline juga tidak membuka upload gambar nyata untuk pengguna.
