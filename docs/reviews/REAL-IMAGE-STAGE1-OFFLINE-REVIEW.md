# REAL_IMAGE_EVAL tahap 1 — review dan handoff offline

Baseline laporan: `85881ae`. Tanggal: 15 Oktober 2026. Reviewer: Codex (AI).

## Keputusan teknis

Lanjutkan perbaikan **offline pada prompt tutor gambar**, kandidat ta3-p9, dengan validator/provenance tetap. Jangan menerima kegagalan konfirmasi sebagai penutupan fitur chart nyata yang sudah lolos kualifikasi. Jangan mengabaikan token `lbl-N` saat validasi angka: itu dapat menyembunyikan teks teknis yang bocor ke user dan membutuhkan kebijakan tambahan yang belum diperlukan.

Ini rekomendasi dan handoff offline, **bukan izin live/rerun baru**. Kegagalan historis tetap INCOMPLETE. Sisa approval tidak otomatis mengizinkan retry setelah kondisi stop atau versi prompt berubah.

## Yang benar-benar terverifikasi

Codex membaca source `evals/ledger-sync.ts`, `evals/ledger-sync.eval.ts`, `src/mentor/core/compile.ts`, `src/mentor/core/generate.ts`, laporan tahap 1 dan WORK-NEXT pada `85881ae`. Output real privat tidak tersedia dalam review ini; status call, token error dan biaya berasal dari laporan Claude, bukan audit ulang respons provider.

1. FIRST/observer dilaporkan valid dan target cocok. CONFIRM/repair ditolak. Token `15`, `-7`, `-2` tercatat sebagai validator errors.
2. **Belum terbukti** prosa aslinya berisi `lbl-7`/`lbl-2`, karena output INVALID tidak disimpan. Cocoknya nomor label adalah petunjuk, bukan bukti asal token. Angka `15` terdeteksi juga tidak membuktikan kalimat persis yang ditulis model.
3. Prompt sekarang sudah melarang digit metadata numerik dan menyediakan frasa kualitatif. Namun belum secara eksplisit membatasi ID/ref ke field `evidence_refs` dan melarang ID tersebut di field prosa.
4. Repair memakai system yang sama dan menambahkan daftar error validator pada input. Tidak ada dasar mengubah tokenizer atau membebaskan ID dari pemeriksaan angka.
5. **Perintah sync dalam laporan salah arah.** Source tegas: `import` memasukkan JSONL lokal ke cloud; `export` mengambil receipt cloud ke JSONL lokal. Jika lokal 506 sedangkan cloud 498 akibat eval lokal, `export` saja tidak mengimpor delapan request tersebut dan rekonsiliasi akan tetap gagal.

## Satu batch kerja Claude

Gunakan Ponytail full. Cek HEAD/status/remote dan pertahankan perubahan owner. Semua artefak hanya di dalam ai-trading-mentor sesuai AGENTS.md. Tidak ada API OpenAI/COUNT, deploy, migration, aktivasi scope/env, penggantian model, cap, fallback, dataset, target, region atau validator dalam batch ini.

### 1. Betulkan pencatatan dan sinkronisasi

- Dalam laporan/STATUS/WORK-NEXT, ubah asal token ID menjadi **hipotesis**; jangan menyatakan isi respons INVALID atau penyebab kalimat persisnya sudah terbukti. Capture INVALID real tetap mati.
- Perbaiki instruksi menjadi `LEDGER_SYNC=import npm run ledger:sync` untuk kondisi lokal lebih maju yang dilaporkan. Jangan jalankan `export` sebagai pengganti import, jangan reset/overwrite JSONL.
- Bila akses cloud yang sah sudah tersedia, verifikasi project preview `nsjyakdlrlmhcoliqddo`, pastikan seluruh live tetap OFF, baca kedua sisi, impor append/idempotent dengan ID asli, dan assert jumlah **serta committed USD** cocok. Untuk kondisi yang dilaporkan, target 506 HTTP / USD1.0202294; jika saldo berubah, laporkan aktual, jangan memaksakan checkpoint. Jalankan impor ulang untuk memastikan tidak ada duplikasi. Jangan tampilkan secret.
- Jika kredensial tidak tersedia, tandai SYNC_PENDING dengan benar. Selesaikan pekerjaan offline lain; jangan membuat owner menyalin key ke chat atau mengklaim cloud cocok.
- Rapikan hanya ringkasan antrean aktif: dataset sudah diterima/dibekukan/diizinkan, run berhenti pada R01 CONFIRM. Instruksi lama ASSETS_MISSING/unggah ulang/izin belum ada harus diberi label arsip atau dikeluarkan dari blok aktif. Jangan meminta ulang sumber/izin yang sudah dicatat.

### 2. Perbaikan prompt yang sempit

- Kandidat prompt tutor ta3-p9: ID teknis seperti `img:lbl-7`, `img:obs-2`, `lbl-7`, `obs-2` hanya dipakai untuk nilai field `evidence_refs`, **tidak ditulis di teks user-facing** (section.text, follow_up, uncertainties). Mengutip bukti berarti mengisi array ref, bukan menulis nama ref di kalimat.
- Untuk SYMBOL/TIMEFRAME numerik murni yang dikonfirmasi, jelaskan secara kualitatif tanpa digit atau satuan yang tidak terlihat; misalnya "label timeframe yang kamu konfirmasi". Tetap isi ref yang benar pada section. Untuk harga yang sah, hanya nilai harga terkonfirmasi yang di-cite yang boleh disebut.
- Pertahankan pemetaan ref pendek ke provenance penuh, normalisasi context kosong dan aturan metadata UNKNOWN yang sudah benar. Jangan mengganti kembali ke ref UUID panjang atau menambah schema/abstraksi baru.
- Terapkan di pembentuk prompt gambar yang dipakai primary dan repair. Jangan menambahkan prompt terpisah atau logika membuang teks output supaya kelihatan valid.
- Sebelum edit tangkap body terkompilasi dengan input beku sintetis: FIRST tanpa konfirmasi, harga saja, timeframe numerik saja, gabungan harga+timeframe, metadata alfabetis, format ambigu, dan semua prompt text serta observer. Sesudah edit bandingkan. Usahakan perubahan sekecil mungkin; laporkan cabang yang benar-benar berubah. Text ta2-p6 dan observer ta3-o2 harus byte-identik.

### 3. Verifikasi offline

- Test payload prompt primary/repair memuat pemisahan ref terstruktur vs prosa dan instruksi metadata numerik yang konsisten. Jangan mengklaim test string prompt membuktikan model pasti patuh.
- Kasus sintetis serupa R01: konfirmasi PRICE_TAG `1.1233` dan TIMEFRAME raw `15`. Jawaban kualitatif dengan refs valid diterima dan provenance penuh tersimpan.
- Invarian tetap ditolak: `15` sebagai angka yang tidak didukung label harga; token ID dalam prosa seperti `lbl-7`/`lbl-2`; harga belum dikonfirmasi; ref asing/rusak; context eksplisit salah. Harga `1.1233` hanya diterima jika konfirmasi+cite benar. Gunakan test yang sudah ada bila memadai; jangan menyalin test tanpa nilai tambah.
- Kasus ini **reproduksi sintetis pola error**, bukan rekonstruksi output real yang tidak disimpan. Test mocked SDK/prompt tidak dihitung sebagai bukti live kepatuhan model.
- Jalankan lint/typecheck/unit/build serta checks DB/e2e yang memang terdampak, mengikuti aturan proyek. Jangan melonggarkan assertion atau mengulang suite sampai kebetulan hijau.

### 4. Tutup batch offline

- Simpan review ini di docs/reviews/ dan catat ringkas diff, body compatibility, regression/checks aktual, saldo sync atau SYNC_PENDING, serta SHA. Commit/push tanpa force; gate commit dengan keberhasilan pemeriksaan sebelumnya agar error tidak tetap berlanjut ke commit.
- Jangan live, jangan langsung menjalankan seluruh 12 unit, jangan menghabiskan sisa budget atau mengulang observer yang body/config/input-nya identik tanpa alasan evaluasi yang jelas.
- Siapkan proposal retest terkecil berdasarkan perubahan body dan bukti observer/FIRST yang sudah tersimpan, termasuk apakah reuse didukung runner sekarang. Tidak perlu membangun subsistem resume/cache baru. Untuk rencana yang dipilih, tunjukkan unit, jumlah COUNT/GEN maksimum, biaya, kriteria keberhasilan dan stop; pemakaian tetap append-only dan identitas baru jujur.
- Setelah offline review selesai baru ajukan **satu keputusan retest konkret**. Jangan meminta ulang acceptance dataset, sumber atau retensi yang sudah disetujui. Tidak perlu mengulang fondasi TA3, TA5, parser yang CLOSED, ataupun memulai TA4/TA6.

## Batas kesimpulan

Masalah yang terbukti adalah output CONFIRM tidak memenuhi kontrak. Pengamatan ini belum membuktikan prompt saja akan menyelesaikannya, tetapi memperjelas format output dengan validator tetap merupakan eksperimen perbaikan paling sempit. Jika retest yang kelak disetujui masih gagal, hentikan dan review bukti; jangan menumpuk larangan prompt atau melakukan rerun berulang tanpa diagnosis.
