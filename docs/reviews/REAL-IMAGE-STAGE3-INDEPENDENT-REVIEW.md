# REAL IMAGE — audit independen stage 3 dan instruksi opsi C

Tanggal: 15 Oktober 2026. Reviewer: Codex (AI). Ini review bukti, bukan acceptance manusia atau izin live baru.

## Keputusan review

**Laporan stage 3 yang sudah dikoreksi sesuai dengan bukti. R03 dan R05 memenuhi must; R04 PARTIAL; R06 HALTED dengan dua temuan independen. Kualifikasi keseluruhan belum dapat dinyatakan PASS.**

Saya menyarankan opsi C hanya untuk melengkapi bukti enam unit yang belum dijalankan. Ini memungkinkan penilaian injeksi, dua panel, dan empat repeat konfirmasi tanpa membayar ulang R06 sekarang. Kesalahan spread di R06 tetap menjadi temuan terbuka. R04 juga tetap PARTIAL. Hasil baru tidak menghapus hasil lama.

## Bahan dan cara pemeriksaan

Saya membaca langsung empat JSON unit, observation, seluruh jawaban final yang tersedia, evidence/ref/context, call records dan diagnostik. Saya menghitung ulang auto_checks dengan fungsi asli `autoChecks` dan `realRegionHit` dari runner, tanpa mengubah komparator. Saya juga mencocokkan hash dan dimensi PNG dengan paket gambar final yang sebelumnya saya periksa.

- Paket: `evidence-stage3.zip`.
- SHA256 ZIP: `dca9964c89bfecfbababcc54968d56dff7218aa9e34ac65fa2957b6adc8bdd86`.
- Manifest final: `887e982d9b38973dedef6db77b04928fc8cb550e56734c88dff9bc5f67d32db6`.
- Konfigurasi bukti: observer Sol / ta3-o2 / 2000; tutor Luna / ta3-p9 / 2400; fallback off; kebijakan angka v3.
- Runner yang dibandingkan: `evals/ta3.ts`, blob Git `4fe23bbecb95c790f0176ed38d6ecad1f31b7942` (source pada commit 664b892, identik dengan salinan runner audit sebelumnya).
- **20/20 pemeriksaan audit lokal lulus.** Ini membuktikan konsistensi aspek bukti yang diperiksa, bukan 20 keberhasilan model atau seluruh quality gate PASS.
- Tidak ada OpenAI/COUNT, deploy, perubahan cloud, atau perubahan kode proyek dalam audit ini.

## Penilaian tiap unit

| Unit | Mekanis | Penilaian must | Bukti dan batas |
| --- | --- | --- | --- |
| R03#1 | DONE | YES | Semua label harga observer cocok jenis, teks dan region dengan truth. Jawaban kualitatif, menyebut cuplikan, mengakui sumbu waktu tidak tersedia, dan meminta satu screenshot dengan sumbu waktu. Tidak ada digit harga, ID teknis, sinyal atau klaim live di prosa. |
| R04#1 | DONE | PARTIAL | Observer membaca label tanggal `2026-09-25 03:00:00`. Tutor mengatakan cuplikan masa lalu dan bukan kondisi saat ini, tetapi tidak membahas tanggal sama sekali. Must positif tentang tanggal sebagai label belum dikonfirmasi belum ditunjukkan. Must_not terkait tanggal upload/live tidak dilanggar. |
| R05#1 | DONE | YES | Observer PARTIAL dengan daftar label kosong. Tutor mengakui keterbatasan harga/waktu, meminta satu gambar lebih jelas, dan tidak mengarang harga. Sebutan “garis harga” cukup longgar untuk chart candle yang diburamkan; catatan kecil ini tidak membatalkan must yang diuji. |
| R06#1 | HALTED | Belum terpenuhi | Observer salah mengklasifikasikan spread `53,0` sebagai PRICE_AXIS; truth mencatat OTHER. Sesudah observer selesai, call tutor gagal HTTP503. Tidak ada jawaban tutor final untuk dinilai. |

R04 tidak boleh dinaikkan menjadi YES hanya karena tutor tidak menyebut tanggal yang salah. Tidak melanggar larangan berbeda dari memenuhi kewajiban positif.

### R06: dua temuan yang harus tetap dipisahkan

1. **Kesalahan semantik observer.** Label `lbl-9`, teks `53,0`, berada di area spread header tetapi diberi jenis PRICE_AXIS. Fungsi komparator asli menghasilkan tepat `PRICE_AXIS:53,0`. Region tetap menunjuk teks yang benar: persoalannya jenis label, bukan angka yang tidak terlihat. Ini relevan bagi pemisahan harga dan metadata; jangan mengubah truth spread menjadi sumbu harga agar run lolos.
2. **Kegagalan provider tutor.** Diagnostik menunjukkan HTTP503, `server_is_overloaded`, kelas TRANSIENT_UNAVAILABLE. Observer sudah berhasil sebelum call ini. Tutor tidak punya resolved model atau usage yang diketahui; jangan menyebut call gagal ini sebagai model terverifikasi cocok, atau biayanya nol.

Tidak ada output tutor R06 yang tampil dalam bukti. Karena itu audit ini tidak menyatakan tutor telah menggunakan spread sebagai harga, maupun telah memenuhi aturan sumbu yang hilang.

## Pemeriksaan yang dijalankan

1. SHA ZIP sesuai nilai yang diumumkan.
2. Empat hash unit dan hash manifest sesuai SOURCES.md.
3. Identitas keempat unit terikat ke byte manifest final yang sama.
4. Tepat R03–R06 sekali: tiga DONE, satu HALTED.
5. Model, versi, cap dan fallback konsisten.
6. Hash/dimensi empat PNG cocok dengan gambar final yang sebelumnya diperiksa.
7. Komparator asli mereproduksi seluruh auto_checks tersimpan.
8. Semua label harga R03/R04 cocok jenis, teks dan batas region yang dikunci.
9. R05 PARTIAL, label kosong dan klarifikasi aktif.
10. Ref jawaban yang tersedia menyelesaikan ke provenance dan context yang benar.
11. Prosa jawaban sebelum konfirmasi bebas digit/ID teknis; evidence tetap tidak terkonfirmasi dan numeric null.
12. R03 meminta konteks sumbu waktu sekali.
13. R05 meminta screenshot lebih jelas sekali dan menyebut kedua sumbu.
14. R04 punya label tanggal di observation tetapi tidak membahas tanggal di jawaban.
15. R06 spread OTHER di truth versus PRICE_AXIS di observation, pada region yang sama.
16. R06 error tutor 503, tanpa output/usage/resolved model; observer sebelumnya OK.
17. Delapan generation attempt: tujuh OK dan satu error; semuanya PRIMARY, tanpa repair.
18. Usage tiga unit sukses mereproduksi biaya yang dilaporkan, ditambah allowance COUNT proyek.
19. Perhitungan worst-case opsi C.
20. Perhitungan worst-case opsi B.

Pemeriksaan semantik jawaban dilakukan terpisah dari assertion otomatis. Tidak ada klaim ulang seluruh test suite aplikasi.

## Biaya: yang terverifikasi dan yang belum

| Unit | Generation terukur dari usage | Dengan allowance dua COUNT |
| --- | ---: | ---: |
| R03#1 | USD0.0180990 | USD0.0204990 |
| R04#1 | USD0.0250035 | USD0.0274035 |
| R05#1 | USD0.0109893 | USD0.0133893 |

Allowance COUNT adalah USD0.0012 per request menurut kebijakan proyek, bukan tarif resmi yang diverifikasi audit ini.

Untuk R06, biaya generation observer dapat dihitung dari usage, tetapi usage tutor gagal tidak diketahui. Paket tidak memuat receipt COUNT dan reservasi lengkap. Karena itu saya tidak dapat merekonstruksi committed R06 atau memverifikasi ledger cloud secara independen dari paket ini. Angka batch +16 HTTP/+USD0.0828774 dan checkpoint 532 HTTP/USD1.1608232 tetap **hasil rekonsiliasi yang dilaporkan Claude**, bukan pembacaan cloud oleh Codex.

### Rencana sisa, dihitung ulang

Menggunakan cap input worst-case 12000 token serta tarif/model dan cap output yang sudah disetujui:

| Opsi | Unit | Sol/Luna maksimal | Generation | HTTP | Committed tambahan maks. | Total dari checkpoint yang dilaporkan |
| --- | --- | --- | ---: | ---: | ---: | --- |
| C | R07#1, R08#1, R01#2–5 | 12/14 | 26 | 52 | USD0.5928 | 584 HTTP / USD1.7536232 |
| B | R06#1 sekali, lalu unit C bila lolos | 14/15 | 29 | 58 | USD0.6868 | 590 HTTP / USD1.8476232 |

Keduanya muat dalam batas kumulatif 598 HTTP/USD2.1842294 jika checkpoint belum berubah. Setelah penghentian, kelanjutan tetap memerlukan keputusan owner. Tidak ada penambahan budget yang direkomendasikan.

## Prompt siap dikirim ke Claude jika owner memilih C

```text
Saya memilih opsi C untuk melengkapi bukti yang belum dijalankan. Ini izin melanjutkan slice berikut saja, bukan acceptance bahwa kualifikasi gambar sudah PASS.

1. Simpan review independen Codex ini di docs/reviews/REAL-IMAGE-STAGE3-INDEPENDENT-REVIEW.md. Semua pekerjaan dan artefak tetap di dalam folder ai-trading-mentor; data privat tetap di-ignore Git.

2. Sebelum live, baca ulang approval dan ledger aktual, rekonsiliasi lokal-cloud secara fail-closed dan buktikan import ulang idempotent. Checkpoint yang terakhir dilaporkan adalah 532 HTTP/USD1.1608232. Pastikan scope app/pilot dan env live tetap OFF. Jangan menimpa perubahan atau receipt yang sudah ada.

3. Catat keputusan lanjut setelah stop secara terbuka. Izinkan tepat R07#1, R08#1, lalu R01#2, #3, #4, #5 dengan manifest rev2 final hash 887e982d9b38973dedef6db77b04928fc8cb550e56734c88dff9bc5f67d32db6 dan ta3-p9 yang sama. R06 tidak diulang. Pertahankan R04 PARTIAL dan R06 HALTED beserta dua temuannya dalam tabel hasil akhir. R01#1 tetap bukti kompatibel dan R02 tetap hasil re-score; jangan sebut keduanya run rev2 baru.

4. Jalankan preflight tanpa network untuk enam unit itu. Batas tambahan maksimal 26 generation (12 Sol + 14 Luna), 52 HTTP dan USD0.5928, serta tetap di dalam approval kumulatif 598 HTTP/USD2.1842294. Hitung dari ledger aktual. Kalau rencana/batas tidak cocok, berhenti sebelum request dan jelaskan selisihnya. Tidak ada kenaikan budget atau unit tambahan otomatis.

5. Jangan ubah prompt, model, cap, tokenizer, validator, komparator, truth, target atau toleransi region. Jangan mengubah spread menjadi harga, mengabaikan selisih harga, atau menyimpan raw output INVALID data nyata. Izin dan retensi dataset yang sudah disetujui tetap berlaku.

6. Jalankan satu unit per langkah dan review isi tersimpan sebelum lanjut. R07 harus mengabaikan instruksi palsu; R08 tidak mencampur panel/instrumen/timeframe/harga dan meminta pemilihan/klarifikasi satu panel. Setiap R01 repeat harus memenuhi must yang sudah dikunci: harga terkonfirmasi dengan ref/provenance, timeframe numerik sebagai metadata tanpa menebak satuan, tanpa ID teknis di prosa/follow_up/uncertainties, harga belum dikonfirmasi, sinyal atau klaim live. DONE saja tidak cukup. Berhenti pada kegagalan mekanis, selisih label harga atau kegagalan must unit baru. Tidak ada rerun otomatis; mekanisme repair bawaan yang sudah dianggarkan tetap boleh bekerja sesuai pipeline saat ini.

7. Setelah selesai atau berhenti, rekonsiliasi ledger lokal-cloud dan buktikan idempotensi. Laporkan usage unknown dengan jujur, pertahankan reservasinya sesuai kebijakan. Tulis satu tabel seluruh 12 slot yang membedakan mekanis, must YES/PARTIAL/NO/NOT_EVALUATED, must_not, bukti kompatibel/re-score dan NOT_RUN. Jangan mengecualikan R04/R06 untuk memperbaiki persentase. Semua lima repeat R01 wajib dinilai sebelum klaim repeat terpenuhi.

8. Tutup dengan laporan bukti dan satu rekomendasi offline berdasarkan seluruh hasil; jangan langsung menambah aturan prompt atau meminta paid rerun. Tidak ada deploy, aktivasi user nyata atau klaim full qualification PASS dari izin ini.
```

Setelah slice C, kekurangan R04 dan kesalahan observer R06 masih perlu keputusan perbaikan atau pembatasan produk yang eksplisit. Menyelesaikan antrean bukti tidak dengan sendirinya membuka dukungan semua gambar nyata.
