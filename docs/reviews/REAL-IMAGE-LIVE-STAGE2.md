# Live REAL_IMAGE_EVAL ta3-p9 — R01#1 lolos, berhenti di R02#1 (15 Oktober 2026)

**Hasil: R01#1 DONE + must lolos; R02#1 DONE tetapi runner HALTED:UNDRAWN_PRICE_LABEL → antrean berhenti sesuai izin owner (opsi A).** Tanpa rerun, tanpa perubahan prompt/model/validator/truth.

## Prasyarat
- Akses cloud: Supabase CLI lokal (`./node_modules/.bin/supabase` v2.119.0) dengan login yang sudah ada; project preview `nsjyakdlrlmhcoliqddo` (linked). Service-role key hanya di environment proses (`.scratch/cloud-env.sh`), tidak dicetak/ditulis. `.env.cloud.local` tidak dipakai (tanpa key).
- Scope cloud CLOUD-PREVIEW, PILOT-T1..T3: semua `enabled:false` (sebelum dan sesudah).
- **Rekonsiliasi sebelum live:** `LEDGER_SYNC=import` menyisipkan 8 request + 8 usage; lokal = cloud = 506 / USD1.0202294; impor ulang 0 baris.
- Approval `evals/openai-approval-real-image.json` amandemen opsi A: 598 HTTP / USD2.1842294 kumulatif. Preflight per unit lolos.

## R01#1 (ta3-p9) — DONE, must LOLOS (review agent atas output tersimpan)
- Observer Sol: target PRICE_TAG `1.1233` (`lbl-5`) dan TIMEFRAME `15` cocok dengan truth (kind+text+region); `price_labels_not_in_truth: []`.
- FIRST: penjelasan kualitatif "pada cuplikan", tanpa angka; "saat ini"/"sinyal" hanya dalam penyangkalan.
- CONFIRM (1 call, tanpa repair): `1.1233` disebut dengan ref `lbl-5`, provenance penuh, numeric 1.1233; `15` tampil sebagai evidence terkonfirmasi (numeric null), dijelaskan "label timeframe pada gambar" tanpa digit/satuan; **tidak ada ID teknis di prosa**; tanpa harga belum dikonfirmasi, klaim live atau sinyal.
- 3 generation / 6 HTTP.

## R02#1 — DONE, runner HALTED
- FIRST valid (kualitatif, tanpa angka harga, tanpa sinyal/klaim live).
- `price_labels_not_in_truth`: `PRICE_TAG:4.150,910`, `PRICE_TAG:4.151,440` — observer membaca kotak bid/ask (PENJUALAN/PEMBELIAN) sebagai PRICE_TAG; truth mencatatnya OTHER. Teks sama persis dan benar-benar tergambar; ini **beda jenis label (anotasi vs observer)**, bukan angka karangan. Label harga lain (termasuk format Indonesia `4.150,920`) cocok dengan truth.
- 2 generation / 4 HTTP. Kondisi stop runner → antrean berhenti; R03–R08#1 dan R01#2–5 NOT_RUN.

## Pemakaian aktual
| | HTTP | Committed USD |
| --- | ---: | ---: |
| Sebelum opsi A (tahap 1 + checkpoint) | 506 | 1.0202294 |
| R01#1 | +6 | +0.0290760 |
| R02#1 | +4 | +0.0286404 |
| **Sekarang (lokal = cloud, impor ulang 0)** | **516** | **1.0779458** |
| Sisa izin 598 / 2.1842294 | 82 | 1.1062836 |

Bukti privat: `evals/private/real-image/units/`, laporan `evals/private/real-image/ta3-2026-10-15T07-*-live.*`.

## Keputusan owner berikutnya (tidak ada yang dijalankan)
Kotak bid/ask juga ada di R03 (TradingView) dan turunannya R06/R07/R08, jadi kondisi yang sama kemungkinan berulang.
1. **Tutup kualifikasi di sini** dengan hasil: R01 lolos 1/5 repeat (target), R02 halt karena perbedaan jenis label bid/ask.
2. **Perbaikan offline lalu satu keputusan lanjut:** kontrak anotasi mengizinkan beberapa jenis untuk label tertentu (mis. bid/ask = OTHER atau PRICE_TAG), dikunci sebelum live; perubahan runner/kontrak → review dulu. Ini mengubah kriteria sesudah melihat hasil, jadi harus dicatat terbuka sebagai keputusan owner, bukan koreksi diam-diam.
