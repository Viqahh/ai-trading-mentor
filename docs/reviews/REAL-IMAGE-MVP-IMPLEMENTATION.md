# Implementasi MVP gambar nyata (D-66) — OFFLINE, 15 Oktober 2026

Disetujui owner dengan koreksi wajib [review Codex ab288a4](REAL-IMAGE-MVP-PROPOSAL-INDEPENDENT-REVIEW.md). Tanpa API/COUNT nyata, deploy, aktivasi, reset DB, perubahan approval/ledger atau paid eval. **Bukan full qualification PASS**; permit OpenAI clear-only tidak berubah (output kualitatif tidak memberi izin mengirim gambar nyata ke OpenAI).

## Kebijakan `real-image-qualitative-v1`
- **Gambar uji direview** = hash PNG hasil `processImage` sama dengan clear.png (manifest terverifikasi). Perilaku lama tetap (konfirmasi harga + aturan angka per section).
- **Gambar lain (kualitatif):** konfirmasi PRICE_AXIS/PRICE_TAG ditolak server (`INVALID_INPUT`, sebelum claim/kuota/provider); SYMBOL/TIMEFRAME tetap bisa dikonfirmasi dan tampil sebagai fakta terstruktur; **tidak ada token angka di seluruh prosa** (semua section, follow_up, uncertainties) — termasuk contoh hipotetis dan digit metadata. Text tidak berubah.
- Ditentukan server dari hash snapshot/attachment — bukan nama file, flag client, atau `price_confirmable` dari request. Hash hilang → tidak bisa konfirmasi harga.

## Diff
| Lapisan | Perubahan |
| --- | --- |
| Helper netral | `src/mentor/context/reviewed-image.ts`: `IMAGE_OUTPUT_POLICY`, `reviewedImageSha256()`, `pngSha256()`, `priceConfirmable()`. `local-live.ts` memakainya (`allowedImageSha256` = alias) — tanpa siklus import `image-turn` ↔ `local-live`. |
| Pipeline bersama | `observeAndTeach` menentukan `qualitative` dari `snap.fixture_hash` → `checkConfirmation(…, pricesAllowed)`, `buildImagePrompt({qualitative})`, `checkImageDraft({qualitative})` (field wajib di tipe — caller tidak bisa lupa). Dipakai app dan runner. |
| Service | Pre-claim: `checkConfirmation` dengan `priceConfirmable(snapshot.fixture_hash)`. GET `images[].price_confirmable` dari hash snapshot server. |
| Binding retry | `observer_config.image_output_policy` (JSON yang dibandingkan claim/save RPC): turn FAILED kebijakan lama → VERSION_CHANGED tanpa provider/kuota; COMPLETED lama di-replay apa adanya. |
| Validator | Mode kualitatif: setiap token angka di prosa → `Angka … tidak boleh ditulis: gambar ini hanya dijelaskan secara kualitatif`. Guard harga/ref/context/sinyal lama tetap. |
| Prompt | Tutor gambar **ta3-p10 → ta3-p11**: `QUALITATIVE_RULE` kondisional hanya untuk gambar kualitatif. Observer ta3-o3 tidak berubah. |
| Runner | Hash snapshot = kontrak upload (`pngSha256` fixture; byte yang dikirim tetap file fixture); identitas eval + `image_output_policy`. |
| UI | `ImageUI`: gambar non-review hanya menawarkan centang SYMBOL/TIMEFRAME; catatan singkat di panel label/detail ("hanya pembacaan, tidak dipakai sebagai harga. Kirim satu panel chart.") tanpa janji ketepatan OCR; petunjuk upload "satu panel chart". |
| Trace | `next.config.ts` + `scripts/check-trace.mjs`: route GET conversation kini membawa `clear.png` + `manifest.json`. |

## Kompatibilitas body (input beku sintetis)
| Cabang | sebelum (ta3-p10) | sesudah | Hasil |
| --- | --- | --- | --- |
| `image_first_no_confirm` | `9bf3b2be1905` | `9bf3b2be1905` | identik |
| `image_price_only` | `39be07f4ad62` | `39be07f4ad62` | identik |
| `image_numeric_tf_only` | `6f80b8aa09b0` | `6f80b8aa09b0` | identik |
| `image_price_and_numeric_tf` | `7b4772a476f8` | `7b4772a476f8` | identik |
| `image_alpha_metadata` | `8bb4034a59d4` | `8bb4034a59d4` | identik |
| `image_ambiguous_price` | `bef2f65e2f5f` | `bef2f65e2f5f` | identik |
| `image_explain_chart` | `78a798eebec0` | `78a798eebec0` | identik |
| `image_needs_clarification` | `95d679a180f0` | `95d679a180f0` | identik |
| `qualitative_first` (baru, mode kualitatif) | — | `169763c30ef4` | system + aturan kualitatif; input sama dengan cabang direview yang setara |
| `qualitative_metadata` (baru, mode kualitatif) | — | `880b33a3e210` | system + aturan kualitatif; input sama dengan cabang direview yang setara |
| `qualitative_needs_clarification` (baru, mode kualitatif) | — | `26e9510b236e` | system + aturan kualitatif; input sama dengan cabang direview yang setara |
| `text_ask` | `f1885928cadd` | `f1885928cadd` | identik |
| `text_explain_directly` | `e7849412376f` | `e7849412376f` | identik |
| `text_guide_me` | `db77acd73db4` | `db77acd73db4` | identik |
| `observer` | `af6be4c26274` | `af6be4c26274` | identik |

Cabang gambar direview (8), text ta2-p6 (3) dan observer byte-identik; hanya cabang kualitatif yang berubah (system).

## Regression (gagal pada `ab288a4`, lolos sekarang)
- `tests/unit/real-image-mvp.test.ts`: tabel reproducer Codex (9999 di SUMMARY/SCENARIO/LEARNING_NOTE/INVALIDATION/follow_up/uncertainties ditolak bila kualitatif; clear tetap aturan lama), digit metadata, jawaban kualitatif sah diterima; spread salah jenis / bid-ask tidak bisa dikonfirmasi pada gambar non-review, metadata bisa, clear bisa; kontrak hash (processImage = runner = permit; hash file mentah dan hash hilang → false).
- `tests/db/image-turns.test.ts` (+3): konfirmasi harga gambar non-review ditolak sebelum claim/kuota/provider dan GET `price_confirmable` false/true; angka di follow_up → OUTPUT_INVALID lewat pipeline app (primary + repair, system sama); retry FAILED kebijakan lama → STATE_CONFLICT 0 call/kuota, COMPLETED lama di-replay identik.
- `tests/unit/ta3-eval.test.ts` (+1): runner — clear (hash kontrak upload) tetap konfirmasi harga tanpa aturan kualitatif; fixture non-clear mendapat aturan kualitatif.
- `tests/unit/real-image-eval.test.ts`: R01 gambar non-review — konfirmasi harga ditolak di pipeline bersama sebelum HTTP konfirmasi; tutor menerima aturan kualitatif.
- E2E (+1): gambar non-review tanpa centang harga, catatan tampil, symbol bisa; konfirmasi harga palsu ditolak server (422 INVALID_INPUT).
- Bukti baseline: salinan test tanpa import modul baru dijalankan pada `ab288a4` → 3 unit + 3 DB gagal (perilaku), invarian lolos.
- Penyesuaian test lama yang jujur: field `qualitative: false` eksplisit pada test aturan lama; skenario konfirmasi harga E2E/DB dipindah ke clear.png; ekspektasi label 3→2 dan `observer_config` + kebijakan; pin versi ta3-p11.

## Checks
Unit 432, DB 84, E2E 41, lint, typecheck, build (5 trace).

## Batas
- Kebijakan output tidak membuktikan kepatuhan model nyata; tidak ada eval live.
- Spesifikasi kasus real R01 lama (konfirmasi harga + timeframe) kini berakhir ditolak di konfirmasi menurut desain; spesifikasi eval kualitatif baru belum dibuat (perlu keputusan eval terpisah). Identitas eval sudah memuat kebijakan sehingga bukti lama tidak di-reuse.
- Multi-panel tetap bergantung `needs_clarification` observer; spread observer tetap known limitation (kini tidak bisa menjadi harga terkonfirmasi).
- Hasil historis (R04 PARTIAL, R06, R07, R08, ta3-o3/p10) tidak diubah.

## Koreksi review Codex `df3e136` — kebijakan v2
[Review](REAL-IMAGE-MVP-IMPLEMENTATION-INDEPENDENT-REVIEW.md): F1/F2 ditangani; satu temuan sisa — guard kualitatif memakai `numberTokens` (digit ASCII), sehingga angka fullwidth, Arabic-Indic, Extended Arabic-Indic, Devanagari, superscript dan Roman numeral lolos.
- Patch: hanya guard kualitatif di `checkImageDraft` memakai `t.match(/\p{N}+/gu)`; `numberTokens`, parser US/Indonesia, prompt, observer dan aturan clear/text tidak berubah.
- `IMAGE_OUTPUT_POLICY` = **`real-image-qualitative-v2`** (mengikat retry lewat `observer_config` dan identitas eval). Prompt tetap **ta3-p11**: 15 body (8 clear, 3 kualitatif, 3 text, observer) byte-identik dengan sebelum patch.
- Regression: tujuh bentuk angka × enam lokasi prosa ditolak; primary + repair beraksara Unicode → OUTPUT_INVALID, repair tanpa angka → OK; clear tetap aturan lama; DB: retry turn terikat v1 → STATE_CONFLICT tanpa call/kuota. Test penolakan gagal pada `df3e136` (2 unit + 1 DB), lolos sekarang.
- Checks: unit 435, DB 84, E2E 41, lint, typecheck, build (5 trace).
