# Review independen proposal MVP gambar kualitatif

15 Oktober 2026 · Codex (AI) · proposal `ab288a4`

**Keputusan: proposal memerlukan koreksi sebelum diimplementasikan sebagaimana tertulis. Arah pembatasan konfirmasi harga dapat dipakai, tetapi klaim bahwa validator lama otomatis menolak setiap angka harga terlalu luas. Implementasi offline dapat dilakukan dalam satu batch dengan dua koreksi wajib di bawah. Tidak ada persetujuan live, deploy atau perubahan approval/budget dalam review ini.**

Saya juga mengoreksi asumsi dalam arahan Codex sebelumnya: menutup checkbox harga saja belum menjamin seluruh prosa jawaban menjadi kualitatif. Ini perlu diperbaiki pada batas validasi output, bukan dianggap selesai hanya karena UI tidak menawarkan centang harga.

## Bahan yang dibaca langsung

- `docs/reviews/REAL-IMAGE-MVP-PROPOSAL.md`, blob `d5194ab54dab1b34322455acd64de71d7c682321`.
- `src/mentor/image-turn.ts`, blob `e45876a3bfa0fae642f4abef6d9bf658c9e2d37b`.
- `src/mentor/service.ts`, blob `22a1bc90a1af3ddb967573d34572fd8415f7c48c`.
- `src/mentor/core/local-live.ts`, blob `f987fa16b61f1bd2a5ca2b426e26af1d76efb48d`.
- Validator aktual yang sebelumnya dicocokkan dengan source 448feb7, serta runner yang sudah diaudit; proposal ini belum mengubah kode tersebut.

Tidak ada request OpenAI/COUNT, akses cloud, deploy atau perubahan repo oleh Codex dalam review ini.

## F1 — guard konfirmasi tidak sama dengan guard seluruh output

`checkImageDraft` membatasi angka tanpa dukungan harga terkonfirmasi pada SUMMARY, OBSERVATION dan INTERPRETATION. Di seluruh teks, pemeriksaan lain menolak angka yang cocok dengan label belum dikonfirmasi. Pemeriksaan kedua itu tidak menolak semua angka yang tidak terdapat pada label gambar.

Saya menjalankan enam test diagnosis offline dengan observation R06 tersimpan, `confirmedLabelIds: []`, ref/context yang valid dan **jawaban sintetis buatan audit**, bukan output model nyata:

| Lokasi harga rekaan 9999 | Validator saat ini |
| --- | --- |
| SUMMARY | Ditolak |
| SCENARIO | Diterima |
| LEARNING_NOTE | Diterima |
| INVALIDATION | Diterima |
| follow_up, satu pertanyaan | Diterima |
| uncertainties | Diterima |

Contoh kalimat uji: “Harga pada cuplikan adalah 9999.” Tidak ada label harga 9999 dalam observation dan tidak ada konfirmasi harga. **6/6 test diagnosis sesuai hasil di atas: lima reproduksi celah dan satu kontrol penolakan. Ini bukan enam keberhasilan kebijakan baru.**

Dengan demikian, acceptance “tanpa konfirmasi PRICE berarti setiap harga tutor pasti ditolak” tidak benar untuk validator lama. Menolak konfirmasi PRICE di server menyelesaikan jalur salah jenis spread yang dicentang, tetapi belum menjamin mode kualitatif untuk seluruh bagian output.

### Koreksi minimum yang disarankan

Untuk gambar selain fixture clear yang diverifikasi server, definisikan mode kualitatif secara tegas: **tidak ada token angka dalam seluruh prosa jawaban**, termasuk setiap jenis section, follow_up dan uncertainties. Metadata SYMBOL/TIMEFRAME yang dikonfirmasi boleh tetap tampil sebagai fakta terstruktur di UI; nilai dengan digit tidak perlu ditulis ulang oleh tutor. Contoh hitungan numerik tidak masuk mode gambar kualitatif ini; mode text dan fixture clear tetap memakai perilaku lama.

Terapkan guard sempit pada validator bersama berdasarkan kebijakan gambar yang ditentukan server, bukan berdasarkan nama section atau boolean yang dikirim client. Pertahankan seluruh guard harga, ref, context dan signal yang sudah ada. Test harus mengubah lima contoh yang kini lolos menjadi ditolak; jawaban kualitatif dan clear tetap lolos.

Instruksi gambar saat ini masih mengizinkan contoh angka hipotetis. Jika mode baru melarang angka pada seluruh prosa, tambahkan hanya satu instruksi kondisional yang menyatakan batas mode tersebut agar prompt dan validator tidak bertentangan. Perubahan ini harus dicatat dengan versi/identitas yang sesuai. Jangan mempertahankan klaim “semua prompt byte-identik” jika system atau input untuk gambar nyata memang berubah. Text, observer dan cabang clear yang tidak berubah tetap harus dibandingkan byte-nya.

## F2 — versi kebijakan harus mengikat retry aplikasi

Proposal menyebut versi kebijakan masuk identitas eval dan menyatakan turn lama tidak ditafsirkan ulang. Identitas eval tidak dipakai RPC claim aplikasi.

Source saat ini mengirim `observerConfig(cfg)` ke binding JSON claim. Isinya versi observer/schema, provider/model dan cap; belum ada versi kebijakan gambar. Versi prompt akan ikut fencing bila berubah, tetapi jangan mengasumsikan penambahan field identitas eval saja mengubah binding app.

### Koreksi minimum yang disarankan

Masukkan versi kebijakan gambar ke mekanisme binding retry image yang memang dibandingkan claim, memakai JSON/config yang sudah ada. Test DB harus membuktikan retry FAILED dari kebijakan lama ditolak sebelum provider/kuota dipakai. Replay hasil COMPLETED yang sudah tersimpan tetap dibaca sebagai hasil historis; jangan menghitung ulang atau mengubah isi lama.

Kebijakan harus diperiksa di dua titik yang sudah ada: pre-claim service dan `observeAndTeach`/`checkConfirmation` bersama yang juga dipakai eval. Jangan hanya memasang guard pada UI atau satu route. Penentuan kemampuan harga berasal dari hash attachment/snapshot server; client tidak boleh bisa membuka kemampuan itu lewat `price_confirmable: true`, nama file, atau konteks request.

## Catatan kompatibilitas yang perlu masuk batch yang sama

- `allowedImageSha256()` menghitung hash clear setelah `processImage`; runner saat ini memakai `sha256(bytes)` fixture. Uji clear melalui jalur upload dan runner agar fixture yang sama tidak keliru diperlakukan sebagai gambar terbatas. Pilih satu kontrak normalisasi/hash yang eksplisit; jangan mengatasi kegagalan test dengan mempercayai nama `clear.png` atau flag client.
- `local-live.ts` sudah mengimpor `image-turn.ts`. Mengimpor helper izin itu kembali dari image-turn membuat ketergantungan melingkar dan membawa modul permit/budget ke core gambar. Bila perlu berbagi helper hash, letakkan fungsi kecilnya pada modul netral dan pakai dari kedua pemanggil; tidak perlu abstraksi/pipeline baru.
- GET `price_confirmable` berasal dari server. Hash atau kemampuan yang hilang tidak boleh menghasilkan default true. Checkbox lama, refresh, follow-up dan retry tetap harus ditolak server ketika kebijakan tidak mengizinkan harga.
- Permit OpenAI clear-only tetap berlaku. Kebijakan output kualitatif tidak dengan sendirinya memberikan izin mengirim gambar nyata ke OpenAI.
- R01 lama tidak diubah untuk membuat hasilnya cocok dengan mode baru. Buat identitas/spesifikasi baru untuk metadata/kualitatif. Seluruh kegagalan historis tetap tercatat.

## Acceptance batch offline yang konkret

1. Konfirmasi PRICE_AXIS/PRICE_TAG pada gambar terbatas ditolak sebelum HTTP; payload palsu dan pilihan lama tidak dapat membukanya. SYMBOL/TIMEFRAME tetap dapat dikonfirmasi sebagai metadata.
2. Seluruh lokasi harga rekaan di tabel ditolak dalam mode kualitatif, termasuk primary dan repair. Jawaban kualitatif dengan ref/context sah diterima.
3. Guard berjalan melalui pipeline bersama pada app dan runner. Test tidak memanggil validator baru dengan parameter benar secara manual sementara caller sebenarnya lupa meneruskannya.
4. Retry kebijakan lama ditolak tanpa provider/kuota; hasil historis tidak ditafsirkan ulang.
5. Clear tetap dapat dikonfirmasi dan dikutip melalui upload/app serta runner. Text tetap memakai kebijakan lama.
6. UI menampilkan kemampuan server, dengan pesan singkat yang tidak menjanjikan ketepatan OCR; clear dan gambar lain diuji melalui test provider.
7. Pemeriksaan mencakup unit relevan, DB untuk guard sebelum claim dan binding retry, E2E alur clear/gambar terbatas, lint, typecheck dan build/traces. Tidak ada API nyata, reset DB, deploy, aktivasi, perubahan receipt/approval atau paid eval.

Ini dapat diselesaikan sebagai satu batch implementasi offline dengan regression yang gagal pada baseline. Tidak perlu proposal berulang atau heuristik posisi baru. Review live dan keputusan aktivasi tetap terpisah setelah implementasi tersebut terbukti.
