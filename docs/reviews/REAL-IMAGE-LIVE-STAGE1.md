# Live REAL_IMAGE_EVAL — tahap 1 (R01#1), 15 Oktober 2026

**Hasil: R01#1 INCOMPLETE (CONFIRM OUTPUT_INVALID) → antrean BERHENTI sesuai aturan owner; tanpa rerun otomatis.** Mekanis, bukan human review.

## Dasar
- Keputusan owner (chat 15 Okt 2026), dicatat verbatim di `evals/openai-approval-real-image.json` dan manifest beku privat `fixtures/real/manifest.frozen.json` (sha256 `fbf7425f9c39f6bc…`): sumber/pengambil, acceptance dataset, kirim ke OpenAI, simpan privat sampai 30 hari setelah eval ditutup, maks 92 HTTP / +USD1.1640, berhenti saat gagal, tanpa rerun otomatis. Reviewer AI dataset: Codex (bukan human acceptance).
- Ledger dibaca ulang sebelum approval: 498 HTTP / committed USD0.988762 (sama dengan checkpoint) → `max_requests` 590, `max_cost_usd` 2.152762 TOTAL. Preflight: 12 unit, 46 generation (Sol 24 + Luna 22), sisa 92 HTTP / USD1.164.
- Konfigurasi: observer gpt-6-sol ta3-o2 cap 2000; tutor gpt-6-luna ta3-p8 cap 2400; reasoning low; store false; fallback off; `price-number-auto-v3`; quote policy v2.

## Yang terjadi (R01#1, 4 generation / 8 HTTP)
| Stage | Call | Hasil |
| --- | --- | --- |
| FIRST | observer Sol | OK; quality CLEAR, 30 label (batas observer). SYMBOL `EUR/USD`, TIMEFRAME `15`, PRICE_TAG `1.1236`/`1.1233`, sumbu harga 1.1250–1.1110, sumbu waktu. `price_labels_not_in_truth: []`. |
| FIRST | tutor Luna | OK (TUTOR); penjelasan kualitatif "pada cuplikan", tanpa angka; uncertainties symbol/timeframe/waktu belum dikonfirmasi. |
| CONFIRM | — | Target cocok dengan truth (kind+text+region) → label observer `lbl-7` (PRICE_TAG 1.1233) + `lbl-2` (TIMEFRAME 15) dikonfirmasi. |
| CONFIRM | tutor Luna | INVALID: `Angka 15 tanpa label gambar terkonfirmasi` (menulis digit timeframe). |
| CONFIRM | repair Luna | INVALID: `Angka -7`, `Angka -2 tanpa label gambar terkonfirmasi`. |

Bacaan "-7"/"-2" hampir pasti berasal dari ID label terkonfirmasi (`lbl-7`, `lbl-2`) yang ditulis tutor di teks; tokenizer v3 membaca tanda menempel setelah huruf (v2 akan menolak sebagai `7`/`2`). Teks mentah tidak tersimpan (capture output invalid dilarang untuk data nyata), jadi ini inferensi dari pesan validator, bukan bukti teks.

## Biaya dan status
- Ledger lokal: 506 HTTP (250 COUNT) / committed USD1.0202294 (+8 HTTP / +USD0.0314674). Sisa approval 84 HTTP / USD1.1325326 **tidak dipakai**.
- Cloud ledger belum disinkron (key cloud tidak tersedia di sesi; pilot/env off): local 506 vs checkpoint cloud 498. Sinkron = `LEDGER_SYNC=export npm run ledger:sync` dengan kredensial owner di Terminal.
- Bukti privat: `evals/private/real-image/units/` dan `evals/private/real-image/ta3-2026-10-15T06-51-32-828Z-live.*`.

## Temuan dan opsi (keputusan owner; tidak ada yang dijalankan)
Validator bekerja sesuai kebijakan (tidak dilonggarkan). Kegagalan = kepatuhan tutor pada dua aturan: timeframe angka murni tidak ditulis sebagai digit, dan ID ref tidak ditulis di prosa.
1. **Terima sebagai hasil kualifikasi:** R01 gagal pada CONFIRM; tutup antrean dengan known limitation.
2. **Perbaikan offline lalu satu approval baru:** contoh (a) instruksi tutor ta3-p9 yang lebih tegas: jangan menulis ID ref/`lbl-…` di teks dan jangan menulis digit timeframe; (b) validator mengabaikan token berbentuk ref (`img:lbl-N`/`lbl-N`) dalam pemeriksaan angka — perubahan kebijakan, perlu review. Keduanya mengubah prompt/validator → perlu keputusan owner dan review sebelum live lagi; sisa budget tidak dipakai otomatis.
