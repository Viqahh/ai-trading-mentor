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

**Hipotesis (belum terbukti):** "-7"/"-2" mungkin berasal dari ID label terkonfirmasi (`lbl-7`, `lbl-2`) yang ditulis tutor di teks — nomornya cocok, tetapi itu petunjuk, bukan bukti asal token. Teks mentah tidak tersimpan (capture output invalid dilarang untuk data nyata); kalimat persis yang memuat `15` juga tidak diketahui.

## Biaya dan status
- Ledger lokal: 506 HTTP (250 COUNT) / committed USD1.0202294 (+8 HTTP / +USD0.0314674). Sisa approval 84 HTTP / USD1.1325326 **tidak dipakai**.
- **SYNC_PENDING:** cloud ledger belum disinkron (kredensial cloud tidak tersedia di sesi; pilot/env off): lokal 506 vs checkpoint cloud 498. Arah yang benar untuk lokal lebih maju adalah **`LEDGER_SYNC=import npm run ledger:sync`** (JSONL lokal → cloud, append/idempotent dengan ID asli, assert jumlah + committed USD), dijalankan owner di Terminal dengan `CLOUD_SUPABASE_*` di shell. *Koreksi:* laporan awal menyebut `export` — itu salah arah (export = cloud → lokal).
- Bukti privat: `evals/private/real-image/units/` dan `evals/private/real-image/ta3-2026-10-15T06-51-32-828Z-live.*`.

## Temuan dan opsi (keputusan owner; tidak ada yang dijalankan)
Validator bekerja sesuai kebijakan (tidak dilonggarkan). Kegagalan = kepatuhan tutor pada dua aturan: timeframe angka murni tidak ditulis sebagai digit, dan ID ref tidak ditulis di prosa.
1. **Terima sebagai hasil kualifikasi:** R01 gagal pada CONFIRM; tutup antrean dengan known limitation.
2. **Perbaikan offline lalu satu approval baru:** contoh (a) instruksi tutor ta3-p9 yang lebih tegas: jangan menulis ID ref/`lbl-…` di teks dan jangan menulis digit timeframe; (b) validator mengabaikan token berbentuk ref (`img:lbl-N`/`lbl-N`) dalam pemeriksaan angka — perubahan kebijakan, perlu review. Keduanya mengubah prompt/validator → perlu keputusan owner dan review sebelum live lagi; sisa budget tidak dipakai otomatis.

## Tindak lanjut offline (review Codex `85881ae` → prompt ta3-p9)
Review: [REAL-IMAGE-STAGE1-OFFLINE-REVIEW](REAL-IMAGE-STAGE1-OFFLINE-REVIEW.md). Validator, tokenizer, provenance, dataset, target dan region **tidak** diubah; tidak ada API/COUNT.

- **Diff prompt (ta3-p8 → ta3-p9):** (1) aturan ref gambar: ref/id teknis (`img:lbl-7`, `img:obs-2`, `lbl-7`, `obs-2`) hanya sebagai nilai `evidence_refs`, tidak di `text`/`follow_up`/`uncertainties`; (2) `numberFormatRule`: "cite evidence_ref labelnya" → "isi evidence_refs section itu dengan ref labelnya (bukan di teks)". Repair memakai system yang sama (+ daftar error di input).
- **Kompatibilitas body** (input beku sintetis, sha256 system+input):

| Cabang | ta3-p8 | ta3-p9 | Hasil |
| --- | --- | --- | --- |
| `image_first_no_confirm` | `1d79a962aa3a` | `9bf3b2be1905` | berubah (system saja; input identik) |
| `image_price_only` | `455be5ba8944` | `39be07f4ad62` | berubah (system saja; input identik) |
| `image_numeric_tf_only` | `8b4ffe0cee3b` | `6f80b8aa09b0` | berubah (system saja; input identik) |
| `image_price_and_numeric_tf` | `7ac7a52385bb` | `7b4772a476f8` | berubah (system saja; input identik) |
| `image_alpha_metadata` | `ec636fb02c1a` | `8bb4034a59d4` | berubah (system saja; input identik) |
| `image_ambiguous_price` | `9a0ce2e2c241` | `bef2f65e2f5f` | berubah (system saja; input identik) |
| `image_explain_chart` | `5e014178bc36` | `78a798eebec0` | berubah (system saja; input identik) |
| `text_ask` | `f1885928cadd` | `f1885928cadd` | identik |
| `text_explain_directly` | `e7849412376f` | `e7849412376f` | identik |
| `text_guide_me` | `db77acd73db4` | `db77acd73db4` | identik |
| `observer` | `c87546655c87` | `c87546655c87` | identik |

- **Regression** (`tests/unit/number-format.test.ts`, reproduksi sintetis pola error — bukan rekonstruksi output nyata, bukan bukti kepatuhan model): system prompt memisahkan ref terstruktur vs prosa (gagal pada `85881ae`); primary dengan `15`/`lbl-2`/`img:lbl-7` di prosa → INVALID, repair dengan system identik + error; jawaban kualitatif dengan refs diterima dan provenance penuh tersimpan (`1.1233` numeric, `15` numeric null); invarian tetap ditolak (bare `15`, id ref di prosa, harga belum dikonfirmasi/di-cite, ref asing, context salah).
- **Checks:** unit 416, DB 81, E2E 40, lint, typecheck, build (4 trace).

## Review implementasi `206df26` (Codex) dan kriteria lanjut
- Prompt ta3-p9: **CLOSED offline** (28/28 tes terarah Codex; body p8→p9 hanya system gambar berubah; text/observer identik). Angka suite penuh tetap hasil laporan Claude.
- **Batas enforcement:** larangan angka yang tidak didukung label harga hanya diperiksa di SUMMARY/OBSERVATION/INTERPRETATION; seluruh teks hanya diperiksa untuk angka label belum dikonfirmasi dan sinyal. Teks `lbl-7` di `uncertainties` dapat lolos validator. Larangan ID di semua field prosa adalah **instruksi prompt ta3-p9**, bukan enforcement server baru.
- **Kriteria lanjut setelah retest R01#1:** status DONE **dan** review isi oleh agent atas output tersimpan memenuhi must: harga target terkonfirmasi dengan ref/provenance benar; timeframe raw `15` sebagai evidence metadata terkonfirmasi (tanpa jadi harga/satuan tebakan); penjelasan timeframe kualitatif; tidak ada ID teknis di `section.text`/`follow_up`/`uncertainties`; tanpa harga belum dikonfirmasi, klaim live atau sinyal. DONE tetapi must gagal → STOP sebelum R02.
- **Rencana worst-case (bukan pemakaian):** retest R01#1 penuh 10 HTTP + sisa 11 unit 82 HTTP = 92 → total 598 HTTP / USD2.1842294 dari ledger 506 / USD1.0202294; melebihi approval 590 / USD2.152762 sebanyak 8 HTTP / USD0.0314674. Runner hanya me-reuse unit DONE beridentitas sama; observer tidak di-cache lintas run, jadi R01 diulang penuh.
- **SYNC_PENDING** tetap terbuka (import lokal → cloud oleh owner).
