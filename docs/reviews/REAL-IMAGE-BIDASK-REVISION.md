# Revisi anotasi bid/ask (rev2) — offline, 15 Oktober 2026

Dasar: [review Codex c303ea8](REAL-IMAGE-BIDASK-ANNOTATION-REVIEW.md). Tanpa API/COUNT, deploy, perubahan prompt/model/validator/tokenizer/schema/region/runner. Status: **menunggu penerimaan owner**.

## Konvensi yang dikunci
Angka harga di dalam kotak bid/ask (PENJUALAN/PEMBELIAN) = **PRICE_TAG** (konteks bid/ask; bukan close, bukan harga live terverifikasi). Caption PENJUALAN/PEMBELIAN, spread, volume dan OHLC tetap OTHER. Konfirmasi user + citation tetap wajib sebelum angka harga dipakai tutor. Tidak ada `allowed_kinds` generik; OTHER lain tidak boleh menjadi PRICE_TAG.

## Revisi terbuka (setelah hasil live tahap 2)
- Manifest terpisah `fixtures/real/manifest.rev2.json` (privat, sha256 `d065a6b1…`); `manifest.frozen.json` (sha256 `fbf7425f…`) tetap utuh sebagai dasar hasil tahap 1/2. R02#1 tetap **HALTED** menurut truth lama.
- 10 label berubah jenis OTHER → PRICE_TAG: R02/R06/R08 `4.150,910`, `4.151,440`; R03/R07 `55,93800`, `55,96100`. Region, PNG dan label lain tidak berubah; R01/R04/R05 identik. Fixture yang direvisi kembali NOT_REVIEWED.

## Re-score offline (comparator `autoChecks` asli, diekstrak dari evals/ta3.ts tanpa diubah)
- **R02#1 tersimpan:** frozen → 2 mismatch (bid/ask); rev2 → `[]`. 17 label harga observer (14 sumbu, 3 tag) cocok jenis+teks dan lolos kriteria region. Non-harga informatif: `Vol · Tick`, `156,11 K` dibaca INDICATOR (truth OTHER). Jawaban tutor FIRST: kualitatif, tanpa angka harga/sinyal/klaim live.
- **R01#1 ta3-p9:** re-score frozen = rev2 (`[]`); entri fixture identik; identitas hanya berbeda `manifest_sha256` → bukti kompatibel (indeks di paket bukti), runner tidak diubah dan tidak me-reuse otomatis.

## Paket privat (diabaikan Git)
- `evals/private/real-image/review-package-rev2.zip` (sha256 `0c4969b6…`): paket review visual rev2, link relatif dicek.
- `evals/private/real-image/evidence-stage2.zip` (sha256 `f880e0f0…`): unit R01#1 p9 + R02#1, kedua manifest, re-score, identitas, `COMPATIBILITY.md`. Tanpa gambar/key/.env/output INVALID (pemindaian: hanya false positive `mask-unlabelled-numbers-v1`).

## Rencana lanjut (preflight aktual, tanpa network; belum dijalankan)
Ledger 516 / USD1.0779458 (lokal = cloud). Batas izin 598 / USD2.1842294.

| Pilihan | Unit | Max GEN | Max HTTP | Worst USD | Kumulatif worst |
| --- | --- | ---: | ---: | ---: | ---: |
| A — terima re-score R02 | R03–R08#1, R01#2–5 | 38 (Sol 20 + Luna 18) | 76 | 0.9688 | 592 / 2.0467458 |
| B — retest R02#1 juga | R02–R08#1, R01#2–5 | 41 (Sol 22 + Luna 19) | 82 | 1.0628 | 598 / 2.1407458 |

Keduanya dalam izin; tidak ada tambahan budget. Approval live harus diikat ke hash rev2 setelah owner menerima revisi. Stop mekanis **dan kualitas** tetap berlaku; R01#2–5 dinilai dengan must R01 yang sama.
