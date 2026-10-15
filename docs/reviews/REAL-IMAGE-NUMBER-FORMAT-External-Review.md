# External review — format angka chart nyata

Checkpoint terbaru: **CLOSED offline pada 9731054**, berdasarkan source aktual dan 15/15 tes terarah Codex. Resolusi ada di bagian akhir. Kualifikasi chart nyata belum dijalankan; live dataset tetap NOT APPROVED.

**Tidak ada instruksi koreksi kode aktif di file ini. Handoff 288395c/01e6a3d di bawah adalah arsip bukti dan sudah ditutup. Antrean kembali ke dataset asli dan approval live setelah review.**

**Source:** 288395c35e1ff9bd83cf8ae4cd8c38195db22179
**Reviewer:** Codex (AI), 15 Oktober 2026
**Verdict:** satu temuan tersisa sebelum signoff parser. Live tetap NOT APPROVED.

## Yang sudah terverifikasi

Codex membaca perubahan context/compile/validate dan tes format angka. Pemeriksaan langsung memakai source validator beserta contracts/state/historical dependency commit ini, bukan menyalin logika ke validator tiruan.

Kontrol berikut bekerja:
- label Indonesia confirmed+cited dan penulisan US setara diterima;
- harga ambigu dan harga belum dikonfirmasi ditolak;
- token unsigned mempertahankan separator utuh;
- numeric TIMEFRAME tidak mendapat nilai harga.

Codex tidak mengulang 410 unit/81 DB/40 E2E atau build yang dilaporkan Claude, tidak memeriksa cloud, dan tidak menjalankan model/COUNT/deploy.

## F1 — P1: tokenizer menghilangkan tanda angka

Lokasi: src/mentor/contracts/context.ts, numberTokens. readNumber menerima tanda ASCII +/-, tetapi numberTokens hanya mengambil digit dan separator. Validator kemudian membandingkan besar angka tanpa tandanya.

Reproducer dengan label PRICE_TAG "1.1233" yang confirmed+cited:
- Jawaban SUMMARY "Harga -1.1233 pada cuplikan." menghasilkan ok:true / COMPLETED.
- Evidence tersimpan numeric +1.1233, sementara jawaban menyatakan nilai negatif.
- Kebalikannya: label sah "-1.1233" dengan jawaban "-1.1233" ditolak karena token berubah menjadi +1.1233.
- Minus Unicode U+2212 juga dilewati oleh tokenizer sehingga dapat lolos sebagai angka positif.
- Unconfirmed label "-1.1233" dapat disebut dalam SCENARIO "-1.1233" karena token positif tidak cocok dengan daftar nilai negatif yang dilarang.

Ini kesalahan tanda pada provenance angka, bukan masalah locale yang ambigu. Kedua reproducer ASCII juga gagal dengan perilaku yang sama pada source a65e6e9: celah sudah ada sebelumnya, bukan terbukti diperkenalkan oleh 288395c.

## Bukti lokal

Sembilan tes memakai fungsi validator/kontrak aktual, Vitest 5.0.3 dan dependensi lokal:
- source 288395c: **4 PASS / 5 FAIL**;
- kandidat dua baris di scratch: **9 PASS / 0 FAIL**;
- kontrol a65e6e9 untuk dua perilaku ASCII: keduanya FAIL.

Tes mencakup kontrol locale di atas, wrong-sign, legitimate negative, Unicode minus, unconfirmed signed value pada SCENARIO, serta bullet "- " yang tidak boleh dianggap tanda negatif.

Kandidat diuji hanya di scratch lalu source review dipulihkan. Tidak ada perubahan repo/push/ledger oleh Codex.

## Kandidat minimum yang sudah diuji

Pertahankan tanda saat tokenisasi dan perlakukan minus Unicode matematika secara konsisten melalui parser bersama. Raw label/evidence tetap persis seperti input; normalisasi hanya saat membaca nilainya.

~~~diff
 export function readNumber(text: string): NumberReading {
-  const t = text.trim();
+  const t = text.trim().replace(/\u2212/g, "-");
 ...
-export const numberTokens = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];
+export const numberTokens = (text: string) => text.match(/[+\u2212-]?\d+(?:[.,]\d+)*/g) ?? [];
~~~

Ini kandidat perilaku, bukan commit produksi. Tambahkan regression di repo dan catat keputusan tanda/normalisasi pada kebijakan format angka. Jangan mengesahkan minus dengan membandingkan Math.abs atau menghapus tanda.

## Handoff Claude — satu koreksi offline

Perbaiki temuan ini pada HEAD aktual dengan Ponytail full. Cek git status/remote dan jaga perubahan owner. Tidak ada API, COUNT, deploy, migration, perubahan approval/ledger/scope/env, UI locale atau pilot baru.

1. Tambahkan regression:
   - confirmed PRICE +1.1233 tidak mengesahkan jawaban -1.1233;
   - confirmed PRICE -1.1233 mengesahkan angka negatif yang cocok;
   - plus/minus tidak ditukar atau dibuang;
   - minus U+2212 tidak lolos sebagai positif; parser dan tokenizer sepakat terhadap nilainya;
   - unconfirmed negative tetap dilarang dalam SCENARIO/LEARNING_NOTE/follow_up;
   - bullet "- " sebelum harga positif tetap bisa dipakai sebagai tanda daftar;
   - separator ID/US, ambiguity, whole-token, ref/context, numeric metadata dan F1/F2 dataset tetap benar.
2. Buktikan test tanda gagal pada 288395c lalu lolos pada fix. Gunakan kandidat minimum di atas atau implementasi lebih kecil dengan perilaku setara.
3. Catat perubahan pada NUMBER_FORMAT_POLICY/identitas eval agar hasil dengan kebijakan lama tidak di-resume diam-diam. Jika payload tutor berubah untuk input yang kini didukung, perbarui versi prompt gambar secara jujur. Text ta2-p6 dan observer ta3-o2 tidak berubah.
4. Jalankan lint/typecheck/unit/build dan integrasi yang relevan untuk validator produksi. Tidak ada eval live atau pengulangan seluruh bukti 46/24/pilot.
5. Perbarui D-63, DATA-CONTRACTS, STATUS/WORK-NEXT secara ringkas. Jangan mengubah verdict historis.
6. Verifikasi diff/whitespace/secret, commit/push tanpa force menurut workflow repo; tidak deploy.

Setelah koreksi, antrean kembali ke file asli/R04 bertanggal/anotasi/izin/retensi. Empat gambar tidak harus diambil ulang dalam bahasa Inggris. Approval live tetap satu paket setelah dataset dan kode dibekukan.

## Review lanjutan 01e6a3d — boundary masih melepas minus

**Source:** 01e6a3d8592267f8e26124de246171489aa73aea.
**Status:** reproducer awal tertutup; temuan tanda belum CLOSED sepenuhnya.

Fix kini menjaga tanda pada angka yang didahului spasi, tetapi negative lookbehind baru menghapus tanda bila didahului huruf, digit, underscore, titik atau koma. Itu bukan penolakan token: engine mengambil digitnya sebagai angka positif.

Dengan PRICE_TAG "1.1233" confirmed+cited, keempat jawaban berikut tetap menghasilkan ok:true:
- "Harga−1.1233 pada cuplikan."
- "Harga-1.1233 pada cuplikan."
- "Harga,-1.1233 pada cuplikan."
- "Harga,−1.1233 pada cuplikan."

numberTokens menghasilkan ["1.1233"] di tiap kasus. Unicode minus setelah digit juga dihapus: "2−1.1233" menghasilkan ["2","1.1233"].

Perilaku harga tidak boleh menjadi benar/salah hanya karena spasi di depan minus. Membedakan rentang ASCII "10-12" dari angka bertanda boleh dipertahankan, tetapi tidak menjadi alasan menghapus tanda di belakang huruf/koma. U+2212 adalah minus matematika, bukan hyphen penamaan versi.

### Bukti aktual dan kandidat minimum

Codex menjalankan validator dan dependency yang sama seperti pemeriksaan sebelumnya, dengan context.ts aktual 01e6a3d. Tidak ada stub validator, model atau network:
- 01e6a3d: **10 PASS / 5 FAIL**, total 15 tes.
- Kandidat scratch berikut: **15 PASS / 0 FAIL**.
- Source review dipulihkan setelah tes; repo tidak diubah.

~~~diff
-export const numberTokens = (text: string) => text.match(/(?:(?<![\p{L}\p{N}_.,])[+\u2212-])?\d+(?:[.,]\d+)*/gu) ?? [];
+export const numberTokens = (text: string) => text.match(/(?:(?<!\p{N})[+-]|\u2212)?\d+(?:[.,]\d+)*/gu) ?? [];
~~~

Kandidat tetap menghasilkan ["1.12","1.13","3","8"] untuk "Rentang 1.12-1.13; ta3-p8", dan tidak menjadikan bullet "- 1.1233" sebagai angka negatif. Kasus signed/Unicode, harga sah, harga belum dikonfirmasi, locale ID/US serta ambiguity dari suite terarah sebelumnya tetap lolos.

Ini bukan klaim parser memahami semua ekspresi matematika; grammar yang tidak didukung harus ditolak/diklarifikasi, tidak diterima lewat penghilangan tanda.

### Handoff koreksi lanjutan — tetap satu scope offline

1. Perbaiki boundary tokenizer pada HEAD aktual. Kandidat satu baris di atas sudah diuji; jangan melonggarkan assertion atau memakai abs().
2. Tambahkan keempat kasus attached-sign, kasus U+2212 setelah digit, dan pertahankan tes range/bullet/versi/sign/locale yang sudah ada. Buktikan kasus negatif gagal pada 01e6a3d, lalu lolos.
3. Catat perubahan semantic tokenisasi pada NUMBER_FORMAT_POLICY/identity. readNumber dan data tutor tidak perlu diubah untuk koreksi ini. **ta3-p8 tetap** jika input/body memang tidak berubah; tidak perlu menaikkan prompt hanya untuk perubahan validator.
4. Jalankan checks relevan untuk parser/validator produksi; catat D-63/STATUS/WORK-NEXT secara ringkas. Jangan ulang eval live atau seluruh bukti lama.
5. Commit/push menurut workflow repo tanpa force. Tetap tanpa API/COUNT/deploy/migration/approval/ledger/scope/env/UI locale atau perubahan observer/text.

Tidak ada keputusan data/budget baru yang perlu diminta untuk memperbaiki boundary offline ini. Setelah tertutup, antrean kembali ke originals/R04 bertanggal/anotasi/izin/retensi. Klaim 412 unit/81 DB/40 E2E dari Claude tidak saya ulang secara penuh.

## Resolusi final — 9731054, 15 Oktober 2026

**Temuan sign/boundary: CLOSED offline** pada 97310540862b6852f9ef5ff0fcb383f45292f27a.

Codex membaca patch context.ts, tests dan policy, lalu menjalankan kembali 15 tes terarah dengan source context aktual dan validator/dependency yang tidak berubah sejak patch sebelumnya. Semuanya PASS, termasuk:
- harga ID/US yang sah, ambiguity dan unconfirmed price;
- tanda ASCII dan U+2212, negative yang cocok/tidak cocok;
- empat attached-sign setelah huruf/koma yang sebelumnya lolos;
- U+2212 setelah digit, range ASCII, versi dan bullet.

Kebijakan kini price-number-auto-v3. Prompt gambar ta3-p8 tetap: perubahan final ini ada pada tokenizer validator, bukan payload tutor. Observer/text tidak berubah.

Patch assertion image-evidence.test.ts tetap mewajibkan error “Angka ... tanpa label gambar terkonfirmasi”; variasi 10/-10 menyesuaikan semantik attached sign, bukan mengizinkan output salah.

Codex tidak mengulang suite penuh 413 unit/81 DB/40 E2E/lint/typecheck/build yang dilaporkan Claude dan tidak memeriksa cloud. Tidak ada repo edit/push/API model/deploy/approval/ledger dari Codex.

Review ini menutup dua reproducer sign yang diketahui; bukan pembuktian parser memahami semua bentuk matematika atau gambar nyata. Dataset tetap ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED.

Antrean satu-satunya: empat file asli di Mac privat; R04 dengan tanggal market terlihat; sumber/pengambil/izin kirim-simpan/lokasi/retensi; hash/derivasi/anotasi serta review manusia. Setelah dataset dibekukan, ajukan satu approval live dari ledger aktual. Tidak perlu batch perbaikan lain dari temuan review ini.
