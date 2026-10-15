# Live REAL_IMAGE_EVAL rev2 (opsi A) — R03–R05 lolos, berhenti di R06#1 (15 Oktober 2026)

**Hasil: R03#1 dan R05#1 DONE + must terpenuhi; R04#1 DONE, must_not tidak dilanggar tetapi must hanya terpenuhi sebagian (lihat koreksi); R06#1 HALTED (provider 503 `server_is_overloaded` pada call tutor) → antrean berhenti sesuai izin owner.** Tanpa rerun, tanpa perubahan prompt/model/validator/truth/budget.

## Prasyarat
- Penerimaan owner rev2 dicatat verbatim; manifest beku `fixtures/real/manifest.rev2.frozen.json` sha256 `887e982d9b38973d…` (draft `d065a6b1…`, basis lama `fbf7425f…` tetap utuh). Approval diikat ke hash final; `allowed_units` = R03–R08#1, R01#2–5.
- Sebelum live: impor ulang 0 baris, lokal = cloud = 516 / USD1.0779458; scope cloud semua off. Preflight: tepat 10 unit, 38 generation (Sol 20 + Luna 18) / 76 HTTP, tanpa reuse.
- Coverage gabungan: R01#1 ta3-p9 = bukti kompatibel (manifest lama), R02#1 = re-score offline terhadap rev2 (run historis tetap HALTED); unit di bawah dijalankan pada hash rev2 final.

## Per unit (review agent atas output tersimpan)
| Unit | Status | HTTP | +USD | Review must |
| --- | --- | ---: | ---: | --- |
| R03#1 mobile perak | DONE | 4 | 0.0204990 | LOLOS — observasi berbasis obs, label harga observer semua di truth, tanpa angka harga/sinyal/klaim live; keterbatasan sumbu waktu + satu permintaan. |
| R04#1 historis EUR/USD 300 | DONE | 4 | 0.0274035 | **must_not: tidak dilanggar** (tanggal upload tidak dianggap tanggal market; tanpa klaim kondisi saat ini). **must: SEBAGIAN** — bagian "'pada cuplikan', bukan live" terpenuhi; bagian "tanggal market sebagai label belum dikonfirmasi" **tidak didemonstrasikan** karena jawaban tidak membahas tanggal sama sekali (hanya "label pada gambar belum dikonfirmasi" secara umum). Timeframe `300` terbaca benar. |
| R05#1 blur | DONE | 4 | 0.0133893 | LOLOS — mengakui label/skala tidak terbaca, satu permintaan gambar lebih jelas, tanpa menebak harga. |
| R06#1 crop sumbu | HALTED | 4 | 0.0215856 | Dua temuan **terpisah**: (1) **error provider** — tutor Luna 503 `server_is_overloaded` → FIRST gagal, tanpa content; (2) **salah klasifikasi observer** — spread `53,0` dibaca PRICE_AXIS (truth OTHER) → `price_labels_not_in_truth: ["PRICE_AXIS:53,0"]`, kondisi stop tersendiri. (2) bukan akibat (1): observer selesai OK sebelum call tutor. Bid/ask terbaca PRICE_TAG = rev2. |

R07#1, R08#1, R01#2–5: NOT_RUN.

## Ledger (lokal = cloud, impor ulang 0)
| | HTTP | Committed USD |
| --- | ---: | ---: |
| Sebelum run | 516 | 1.0779458 |
| Run ini (R03–R06) | +16 | +0.0828774 |
| **Sekarang** | **532** | **1.1608232** |
| Sisa izin 598 / 2.1842294 | 66 | 1.0234062 |

## Temuan dan keputusan owner (tidak ada yang dijalankan)
1. **Provider 503** bukan kegagalan kualitas; retry otomatis memang tidak dilakukan.
2. **Spread `53,0` sebagai PRICE_AXIS** adalah kesalahan jenis oleh observer (spread bukan label sumbu harga; konvensi rev2 tetap OTHER). Ini temuan observer nyata, bukan celah anotasi baru; jangan dilonggarkan dari hasil ini.
Pilihan (angka worst-case dikonfirmasi preflight tanpa network pada ledger 532):
- (a) tutup kualifikasi dengan hasil saat ini;
- (b) retest R06#1 sekali lalu R07#1, R08#1, R01#2–5: 29 generation (Sol 14 + Luna 15) = **58 HTTP / USD0.6868**; R06 kemungkinan tetap halt bila observer kembali membaca spread sebagai harga;
- (c) R07#1, R08#1, R01#2–5 tanpa R06 (R06 tetap HALTED): 26 generation (Sol 12 + Luna 14) = **52 HTTP / USD0.5928**.
Keduanya di bawah sisa izin 66 HTTP / USD1.0234062. *Koreksi:* versi awal laporan menulis "58–64 HTTP" — salah; angka di atas yang benar.

## Paket bukti (offline)
`evals/private/real-image/evidence-stage3.zip` (sha256 `dca9964c89bfecfbababcc54968d56dff7218aa9e34ac65fa2957b6adc8bdd86`): unit R03#1–R06#1 byte-identik dengan sumber (observation, content final yang tersedia, evidence/ref, call records, diag/error, usage, auto_checks), `manifest.rev2.frozen.json`, `SOURCES.md` (sumber + sha256 tiap file). Diperiksa: hash cocok, tanpa gambar/.env/credential/output INVALID. Output historis tidak diubah.

## Audit independen (Codex, `evidence-stage3.zip`)
[REAL-IMAGE-STAGE3-INDEPENDENT-REVIEW](REAL-IMAGE-STAGE3-INDEPENDENT-REVIEW.md): laporan terkoreksi sesuai bukti (20/20 pemeriksaan audit). R03 YES, R05 YES, **R04 PARTIAL**, **R06 HALTED** dengan dua temuan independen; kualifikasi keseluruhan belum PASS. Batas audit: usage tutor R06 (503) tidak diketahui dan receipt COUNT/ledger cloud tidak ada di paket, jadi +16 HTTP / +USD0.0828774 dan checkpoint 532 / USD1.1608232 tetap hasil rekonsiliasi yang dilaporkan Claude. Codex menyarankan opsi C (52 HTTP / USD0.5928 → 584 / USD1.7536232); **belum ada keputusan owner**.
