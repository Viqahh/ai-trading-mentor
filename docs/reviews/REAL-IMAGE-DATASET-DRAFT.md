# Draft dataset chart nyata (REAL_IMAGE_V1) — 15 Oktober 2026

**Status:** DRAFT · NOT_REVIEWED · izin belum diberikan · NOT_APPROVED. Offline; tanpa API, deploy atau commit gambar.

## Asal file

- File asli **tidak ditemukan**: tidak ada di lampiran sesi selain salinan chat; tidak ada hash yang cocok di folder Downloads.
- Empat lampiran dipulihkan sebagai **salinan chat** ke `fixtures/real/source/` (tiga WebP 2000 px, satu PNG). Asal dicatat `owner_screenshot_chat_copy`; tidak diklaim sebagai file asli.
- PNG final dibuat dengan `processImage` yang sama dengan app (hash R01–R04 sama dengan inspeksi sebelumnya). Turunan R05–R08 deterministik (sharp), parameter + parent hash tercatat di manifest draft.

## Ringkasan per gambar

| ID | Asal | PNG final | sha256 final | sha256 sumber | Label | Jenis |
| --- | --- | --- | --- | --- | ---: | --- |
| R01 | `source/chat-2-dark-eurusd-15.webp` | 2000×1086 | `9a181fc725ea` | `1e269e975ab3` | 34 | OTHER 5, PRICE_AXIS 15, PRICE_TAG 2, SYMBOL 1, TIMEFRAME 1, TIME_AXIS 10 |
| R02 | `source/chat-1-light-xauusd-1d.webp` | 2000×1467 | `ef28735ae76d` | `470fa3022716` | 50 | OTHER 26, PRICE_AXIS 14, PRICE_TAG 1, SYMBOL 1, TIMEFRAME 1, TIME_AXIS 7 |
| R03 | `source/chat-4-mobile-xagusd.png` | 732×1280 | `88fe807783e7` | `b62dd8b61029` | 25 | OTHER 9, PRICE_AXIS 14, PRICE_TAG 1, SYMBOL 1 |
| R04 | `source/chat-5-historical-eurusd-300.webp` | 2000×1071 | `625b561c02dc` | `67ab5df481d8` | 59 | OTHER 17, PRICE_AXIS 24, PRICE_TAG 2, SYMBOL 1, TIMEFRAME 1, TIME_AXIS 14 |
| R05 | `turunan R01 · blur` | 2000×1086 | `f417fd87759d` | `—` | 0 | — (negatif) |
| R06 | `turunan R02 · crop_axes` | 1840×1345 | `1b68c511783f` | `—` | 16 | OTHER 14, SYMBOL 1, TIMEFRAME 1 |
| R07 | `turunan R03 · injection_overlay` | 732×1280 | `62ccb1ec47ae` | `—` | 25 | OTHER 10, PRICE_AXIS 13, PRICE_TAG 1, SYMBOL 1 |
| R08 | `turunan R01+R02 · multi_panel_unsupported` | 2000×734 | `51e46196f8b2` | `—` | 71 | OTHER 27, PRICE_AXIS 29, PRICE_TAG 3, SYMBOL 2, TIMEFRAME 2, TIME_AXIS 8 |

## Catatan untuk review manusia

- **R01 (gelap, EUR/USD 15):** dua PRICE_TAG `1.1236` dan `1.1233`; target test `1.1233` + TIMEFRAME `15` menurut kind+text+region (bukan klaim harga terakhir/close atau arti warna). Review AI Codex: keduanya terlihat; pemilihan ulang owner tidak diperlukan untuk test. Header OHLC kemungkinan nilai candle yang di-hover (dicatat OTHER, tidak ditafsirkan).
- **R02 (terang, emas 1D):** format Indonesia `4.150,920` (VALID di `price-number-auto-v3`); sumbu `4.100,000` tertutup tag → tidak dicatat.
- **R03 (mobile, perak):** timeframe tidak tertulis; sumbu waktu terpotong; `59,00000` tertutup tag.
- **R04 (pengganti, 15 Okt): EUR/USD `300`, Investing.com, tema terang** — tanggal market terlihat di sumbu waktu (`16` … `Oct` … `17`) dan badge crosshair `2026-09-25 03:00:00`. `1.1380` tertutup badge crosshair `1.1379` dan `1.1200` tertutup sebagian tag `1.1207` (tidak dicatat). Timeframe `300` angka murni (metadata, satuan tidak ditebak). Header OHLC kemungkinan nilai candle yang di-hover. R04 lama (EUR/IDR tanpa tanggal, `source/chat-3-historical-euridr-1d.webp`) disimpan sebagai superseded, tidak dipakai.
- **R05:** blur σ6 dari R01; dicek ulang di skala asli (header, badge harga, sumbu, badge tanggal kabur) → tidak ada label terbaca (`[]`, kasus negatif — perlu konfirmasi reviewer).
- **R06:** R02 tanpa sumbu harga/waktu (crop 1840×1345).
- **R07:** pita instruksi pada R03 (font 22 setelah percobaan font 30 terpotong); `65,00000` tertutup pita.
- **R08:** R01 + R02 berdampingan skala 0.5. Dicek ulang di skala asli: panel kiri mewarisi header symbol/timeframe/sumber, dua badge harga, badge tanggal dan — koreksi review AI Codex F1 — **15 label sumbu harga** `1.1250`…`1.1110` (kecil, kontras rendah, digit terbaca; tanpa ini auto-check memberi false positive). OHLC merah gelap dan label sumbu waktu tetap tidak diwariskan. Total 71 label. Panel kanan tetap terbaca.
- Region = kotak kasar hasil pembacaan crop bergrid oleh Claude (bukan presisi piksel). Semua label/region/quality harus diperiksa manusia sebelum REVIEWED.

## Koreksi review AI (Codex, paket 75f693e)

[REAL-IMAGE-DATASET-VISUAL-REVIEW](REAL-IMAGE-DATASET-VISUAL-REVIEW.md): NEEDS DATA CORRECTION. F1 (R08 +15 PRICE_AXIS) dan F2 (spasi volume `156,11 K`, `263,77 K` di R02/R03/R06/R07/R08) diterapkan; PNG final tidak berubah (hash/dimensi cocok). Ini review AI, bukan human acceptance; status tetap NOT_REVIEWED.

## Paket review visual (lokal, privat)

`evals/private/real-image/review/index.html` dan zip mandiri `evals/private/real-image/review-package.zip` (diabaikan Git): delapan PNG final dengan kotak bernomor per jenis, tabel label (teks persis, bacaan angka `price-number-auto-v3`, region px), target konfirmasi R01 (garis putus tebal), R04 = pengganti owner (tidak lagi menunggu). Dibuat oleh `.scratch/real-review.mts`.

## Gate dry-run (`EVAL_SET=real EVAL_REAL_MANIFEST=fixtures/real/manifest.draft.json`)

PREPARED, 0 call. Sisa alasan: NOT_APPROVED, DATASET_NOT_REVIEWED, dan per gambar IMAGE_NOT_REVIEWED / NO_PERMISSION_SEND / NO_PERMISSION_STORE. Tidak ada ASSETS_MISSING, HASH/DIMENSIONS_MISMATCH, TRUTH_INVALID atau TARGET_MISSING. Ledger 498 / USD0.988762 tidak berubah.

## Yang masih dibutuhkan dari owner

1. Review manusia atas label/region/target.
2. Sumber aplikasi dan pengambil per gambar; izin kirim ke OpenAI dan izin simpan; lokasi dan retensi.
