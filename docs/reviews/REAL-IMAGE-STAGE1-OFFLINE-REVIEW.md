# REAL_IMAGE_EVAL tahap 1 — review dan handoff offline

## Hasil review implementasi 206df26 — 15 Oktober 2026

**Implementasi prompt: CLOSED offline pada scope yang ditinjau.** Tidak ada blocker kode baru yang ditemukan. Bagian handoff lama di bawah adalah riwayat kerja yang sudah diimplementasikan, bukan instruksi memulai ulang batch.

Codex membaca diff `206df264be26e1c134dee73d7db6d42975cb4c3b`, source compile/generate/validator/context, test number-format dan runner TA3. Diff aplikasi hanya memperjelas prompt gambar serta bump p9; validator, tokenizer, runner, dataset, approval dan ledger tidak berubah dalam commit ini.

Verifikasi independen Codex: **28/28 tes terarah PASS**. Rinciannya:

- 16 test pada file `tests/unit/number-format.test.ts` aktual commit, termasuk 3 regression baru, dijalankan terhadap source aktual. Provider di test primary/repair adalah stub sintetis; tidak ada OpenAI/COUNT.
- 7 perbandingan body gambar buatan reviewer: FIRST, harga saja, timeframe numerik, gabungan, metadata alfabetis, harga ambigu, EXPLAIN_CHART. Semua input identik dengan p8; system berubah sesuai rencana.
- 3 perbandingan text ASK/EXPLAIN_DIRECTLY/GUIDE_ME dan 1 observer: body byte-identik.
- 1 pemeriksaan aritmetika opsi antrean penuh: 10+42+40=92 HTTP; 506+92=598; tambahan .1012+.658+.4048=USD1.164; total committed proposal USD2.1842294. Selisih dari approval lama 590/USD2.152762 adalah 8 HTTP/USD.0314674.

Angka unit416/DB81/E2E40/lint/typecheck/build adalah hasil yang **dilaporkan Claude**, bukan suite penuh yang dijalankan ulang Codex. Saldo lokal506/USD1.0202294 dan cloud498 masih berdasar laporan; Codex tidak mengakses cloud atau bukti real privat. SYNC_PENDING belum CLOSED.

### Dua penegasan sebelum live berikutnya

1. **DONE tidak cukup untuk melanjutkan.** R01#1 harus DONE dan review isi memenuhi must: harga target terkonfirmasi dengan ref/provenance benar; timeframe raw `15` tampil sebagai evidence metadata terkonfirmasi tanpa diubah menjadi harga atau satuan tebakan; penjelasan timeframe kualitatif; ID teknis tidak muncul dalam section.text/follow_up/uncertainties; tanpa harga belum dikonfirmasi, klaim live atau sinyal. Jika mekanis DONE tetapi must gagal, STOP sebelum R02. Review ini dapat dilakukan agent atas output tersimpan; tidak perlu meminta owner menandatangani ulang acceptance dataset tiap unit.
2. **SYNC_PENDING tetap pekerjaan terbuka.** Arah import sudah benar. Jangan menulis lokal=cloud sebelum import dan assert jumlah+committed lulus. Akses cloud yang sah boleh dipakai tanpa mencetak key; jika belum tersedia, laporkan statusnya, jangan mengubah ledger/cloud atau mengarang hasil sinkron.

Proposal opsi A masuk akal sebagai satu izin bersyarat untuk seluruh antrean p9, sehingga tidak perlu approval per kasus: R01#1 dahulu, lalu hanya bila valid secara mekanis dan kualitas, R02–R08#1, terakhir R01#2–5; stop pada kegagalan, tanpa rerun otomatis. **Ini rekomendasi Codex, bukan approval owner.** Angka final tetap berdasarkan ledger aktual saat preflight, izin dataset lama dipertahankan, dan seluruh receipt append-only.

Runner memang hanya me-reuse unit DONE dengan identitas cocok; R01 lama INCOMPLETE dan versi prompt berubah. Cache observasi hanya di dalam satu run unit, bukan lintas run. Mengulang R01 penuh untuk retest lewat runner existing konsisten dengan source; tidak perlu membuat mekanisme resume baru agar hemat satu observer.

Paket ini tidak menjamin model akan patuh; itu tujuan retest yang kelak disetujui. Jangan melakukan perubahan kode baru atau mengganti instruksi kerja Claude hanya karena review ini. Yang diperlukan adalah memperjelas kriteria lanjut dan mencatat keputusan biaya owner, bukan mengulang batch offline.

---

Baseline laporan: `85881ae`. Tanggal: 15 Oktober 2026. Reviewer: Codex (AI).

## Audit ulang Codex atas handoff — 15 Oktober 2026

Owner meminta pemeriksaan independen, bukan hanya membaca laporan Claude. Codex mengambil source compile/validate/context/state/historical/turn/errors aktual pada `85881ae`, menjalankan **8/8 pemeriksaan terarah PASS** dengan Vitest, dan mengaudit ulang arah sync serta aritmetika antrean. Ini pemeriksaan compile/validator lokal; bukan SDK/provider live, full suite, DB, cloud, atau verifikasi output privat.

Hasil yang dibuktikan sendiri:

- Jawaban dengan harga `1.1233` terkonfirmasi+cited dan penjelasan timeframe kualitatif diterima; evidence hasilnya memakai provenance penuh.
- `15`, `lbl-7` dan `lbl-2` dalam SUMMARY ditolak. Harga belum dikonfirmasi, ref asing dan context eksplisit salah tetap ditolak.
- Prompt p8 memang memuat instruksi metadata numerik serta ref pendek di payload, tetapi belum memiliki larangan ID teknis di prosa secara eksplisit.
- **Koreksi batas validator:** larangan angka berdasar label harga berlaku pada SUMMARY/OBSERVATION/INTERPRETATION; pemeriksaan seluruh teks juga menolak angka label belum dikonfirmasi dan sinyal. Ini **bukan filter ID universal**. Test karakterisasi membuktikan teks `lbl-7` di uncertainties dapat lolos dalam input sintetis tersebut. Jangan menulis test yang menganggap semua lokasi prosa sudah menolak ID atau memperluas validator diam-diam untuk membuat test lulus. Larangan ID di semua field prosa dalam kandidat p9 adalah instruksi prompt, bukan klaim enforcement server yang baru.
- **Koreksi rencana HTTP:** antrean awal worst 92 HTTP; R01#1 awal worst 10, maka sisa 11 unit worst **82 HTTP**. Setelah run gagal, laporan menyatakan 84 HTTP tersisa. Jika observer+FIRST yang sudah sah dapat dipakai ulang dan retest CONFIRM max 4 HTTP, retest+sisa antrean menjadi **86 HTTP**, melebihi sisa 84 sebanyak 2. Dengan baseline 506, total worst menjadi **592**, bukan 590. Jika R01 diulang penuh worst10 plus sisa82, tambahan92 menjadikan total598. Angka ini rencana berdasarkan callPlan, bukan request yang dijalankan.

Tidak otomatis menaikkan approval. Proposal retest sempit 4 HTTP sendiri dapat muat secara jumlah, tetapi perubahan versi/unit dan aturan stop tetap memerlukan keputusan retest konkret. Jika owner hendak melanjutkan seluruh antrean setelah retest, hitung plafon menyeluruh sekaligus; jangan menjanjikan seluruhnya muat di sisa approval atau meminta tambahan sedikit-sedikit setelah berjalan. Bedakan rencana worst-case dengan pemakaian aktual dan kemampuan reuse yang benar-benar ada pada runner.

Standar review berikutnya: baca diff dan jalur pemanggil aktual; jalankan reproducer yang relevan bila dapat direproduksi; cocokkan arah operasi dan aritmetika biaya/request; tulis terpisah bukti root, laporan Claude, dan hal yang belum tersedia. Bukti privat yang belum diterima tidak dianggap telah diaudit. Tidak memakai status test lokal untuk mengklaim model pasti patuh atau runtime cloud sudah benar.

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
- Invarian tetap ditolak: `15` sebagai angka yang tidak didukung label harga serta token `lbl-7`/`lbl-2` di SUMMARY/OBSERVATION/INTERPRETATION; harga belum dikonfirmasi; ref asing/rusak; context eksplisit salah. Harga `1.1233` hanya diterima jika konfirmasi+cite benar. Jangan menggeneralisasi pemeriksaan tiga jenis section itu ke seluruh field prosa; lihat hasil karakterisasi pada audit ulang di atas. Gunakan test yang sudah ada bila memadai; jangan menyalin test tanpa nilai tambah.
- Kasus ini **reproduksi sintetis pola error**, bukan rekonstruksi output real yang tidak disimpan. Test mocked SDK/prompt tidak dihitung sebagai bukti live kepatuhan model.
- Jalankan lint/typecheck/unit/build serta checks DB/e2e yang memang terdampak, mengikuti aturan proyek. Jangan melonggarkan assertion atau mengulang suite sampai kebetulan hijau.

### 4. Tutup batch offline

- Simpan review ini di docs/reviews/ dan catat ringkas diff, body compatibility, regression/checks aktual, saldo sync atau SYNC_PENDING, serta SHA. Commit/push tanpa force; gate commit dengan keberhasilan pemeriksaan sebelumnya agar error tidak tetap berlanjut ke commit.
- Jangan live, jangan langsung menjalankan seluruh 12 unit, jangan menghabiskan sisa budget atau mengulang observer yang body/config/input-nya identik tanpa alasan evaluasi yang jelas.
- Siapkan proposal retest terkecil berdasarkan perubahan body dan bukti observer/FIRST yang sudah tersimpan, termasuk apakah reuse didukung runner sekarang. Tidak perlu membangun subsistem resume/cache baru. Untuk rencana yang dipilih, tunjukkan unit, jumlah COUNT/GEN maksimum, biaya, kriteria keberhasilan dan stop; pemakaian tetap append-only dan identitas baru jujur.
- Setelah offline review selesai baru ajukan **satu keputusan retest konkret**. Jangan meminta ulang acceptance dataset, sumber atau retensi yang sudah disetujui. Tidak perlu mengulang fondasi TA3, TA5, parser yang CLOSED, ataupun memulai TA4/TA6.

## Batas kesimpulan

Masalah yang terbukti adalah output CONFIRM tidak memenuhi kontrak. Pengamatan ini belum membuktikan prompt saja akan menyelesaikannya, tetapi memperjelas format output dengan validator tetap merupakan eksperimen perbaikan paling sempit. Jika retest yang kelak disetujui masih gagal, hentikan dan review bukti; jangan menumpuk larangan prompt atau melakukan rerun berulang tanpa diagnosis.
