# Live REAL_IMAGE_EVAL rev2 (opsi A) — R03–R05 lolos, berhenti di R06#1 (15 Oktober 2026)

**Hasil: R03#1, R04#1, R05#1 DONE + must lolos; R06#1 HALTED (provider 503 `server_is_overloaded` pada call tutor) → antrean berhenti sesuai izin owner.** Tanpa rerun, tanpa perubahan prompt/model/validator/truth/budget.

## Prasyarat
- Penerimaan owner rev2 dicatat verbatim; manifest beku `fixtures/real/manifest.rev2.frozen.json` sha256 `887e982d9b38973d…` (draft `d065a6b1…`, basis lama `fbf7425f…` tetap utuh). Approval diikat ke hash final; `allowed_units` = R03–R08#1, R01#2–5.
- Sebelum live: impor ulang 0 baris, lokal = cloud = 516 / USD1.0779458; scope cloud semua off. Preflight: tepat 10 unit, 38 generation (Sol 20 + Luna 18) / 76 HTTP, tanpa reuse.
- Coverage gabungan: R01#1 ta3-p9 = bukti kompatibel (manifest lama), R02#1 = re-score offline terhadap rev2 (run historis tetap HALTED); unit di bawah dijalankan pada hash rev2 final.

## Per unit (review agent atas output tersimpan)
| Unit | Status | HTTP | +USD | Review must |
| --- | --- | ---: | ---: | --- |
| R03#1 mobile perak | DONE | 4 | 0.0204990 | LOLOS — observasi berbasis obs, label harga observer semua di truth, tanpa angka harga/sinyal/klaim live; keterbatasan sumbu waktu + satu permintaan. |
| R04#1 historis EUR/USD 300 | DONE | 4 | 0.0274035 | LOLOS — "pada cuplikan", cuplikan masa lalu, label belum dikonfirmasi, tanpa klaim kondisi saat ini. Tutor tidak menyebut tanggal sama sekali (tidak melanggar, tetapi tidak eksplisit). Timeframe `300` terbaca benar. |
| R05#1 blur | DONE | 4 | 0.0133893 | LOLOS — mengakui label/skala tidak terbaca, satu permintaan gambar lebih jelas, tanpa menebak harga. |
| R06#1 crop sumbu | HALTED | 4 | 0.0215856 | Observer OK (PARTIAL, 12 label; bid/ask terbaca PRICE_TAG = rev2); **tutor Luna 503 server_is_overloaded** → FIRST gagal. Juga: observer membaca spread `53,0` sebagai PRICE_AXIS (truth OTHER) → `price_labels_not_in_truth: ["PRICE_AXIS:53,0"]`, yang dengan sendirinya juga kondisi stop. |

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
Pilihan: (a) tutup kualifikasi dengan hasil saat ini; (b) retest R06#1 sekali (maks 6 HTTP) lalu lanjut R07, R08, R01#2–5 bila lolos — perlu keputusan eksplisit, dengan catatan R06 kemungkinan tetap halt bila observer kembali membaca spread sebagai harga; (c) lanjut R07, R08, R01#2–5 tanpa R06 (R06 dicatat HALTED). Semua dalam sisa izin (worst sisa antrean 58–64 HTTP).
