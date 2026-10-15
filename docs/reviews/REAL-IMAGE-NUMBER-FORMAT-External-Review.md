# External review — format angka chart nyata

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
