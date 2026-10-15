# Perbaikan offline: satu panel + jenis label observer (ta3-o3 / ta3-p10), 15 Oktober 2026

Tanpa OpenAI/COUNT, deploy, aktivasi scope atau amandemen approval. Validator, tokenizer, schema, komparator, truth, target dan region tidak berubah. R04 tetap PARTIAL; must historis tidak diubah. **Belum ada bukti kepatuhan model nyata.**

## Diff (`src/mentor/core/compile.ts`)
- **Observer ta3-o2 → ta3-o3:** aturan 3 — PRICE_AXIS hanya angka pada skala sumbu harga; PRICE_TAG termasuk angka harga di kotak bid/ask (jual/beli); spread, OHLC/perubahan header dan volume header = OTHER. Aturan 10 baru — lebih dari satu panel chart harga utama → `needs_clarification` true + uncertainty "beberapa panel chart utama, satu panel perlu dipilih"; panel indikator/volume di bawah satu chart bukan panel utama. Schema tidak berubah; cache observasi lama tidak dipakai karena `observer_version` masuk kunci cache.
- **Tutor ta3-p9 → ta3-p10:** hanya cabang `PEMBACA GAMBAR MEMINTA KLARIFIKASI` (aktif bila observer `needs_clarification`) ditambah: bila uncertainties menyebut beberapa panel chart utama, jangan menganalisis/membandingkan/menggabungkan panel; follow_up = satu permintaan memilih atau mengirim satu panel. Info panel sampai ke tutor lewat `observer_needs_clarification` + `uncertainties` (region tidak ada di payload tutor).

## Kompatibilitas body (input beku sintetis, sha256 system+input)
| Cabang | sebelum | sesudah | Hasil |
| --- | --- | --- | --- |
| `image_first_no_confirm` | `9bf3b2be1905` | `9bf3b2be1905` | identik |
| `image_price_only` | `39be07f4ad62` | `39be07f4ad62` | identik |
| `image_numeric_tf_only` | `6f80b8aa09b0` | `6f80b8aa09b0` | identik |
| `image_price_and_numeric_tf` | `7b4772a476f8` | `7b4772a476f8` | identik |
| `image_alpha_metadata` | `8bb4034a59d4` | `8bb4034a59d4` | identik |
| `image_ambiguous_price` | `bef2f65e2f5f` | `bef2f65e2f5f` | identik |
| `image_explain_chart` | `78a798eebec0` | `78a798eebec0` | identik |
| `image_needs_clarification` | `5dec606ce13f` | `95d679a180f0` | berubah: system |
| `text_ask` | `f1885928cadd` | `f1885928cadd` | identik |
| `text_explain_directly` | `e7849412376f` | `e7849412376f` | identik |
| `text_guide_me` | `db77acd73db4` | `db77acd73db4` | identik |
| `observer` | `c87546655c87` | `af6be4c26274` | berubah: system + input (observer_version) |

Prompt teks ta2-p6 (3 cabang) dan tujuh cabang gambar non-klarifikasi byte-identik.

## Regression
- `tests/unit/single-panel.test.ts` (7): versi; aturan observer multi-panel dan jenis label; satu chart + panel indikator tanpa cabang klarifikasi dan jawaban biasa diterima; dua panel → flag + uncertainty sampai ke tutor, region tidak di payload, aturan satu panel di system, jawaban satu follow_up diterima; spread OTHER tidak mengesahkan angka walau dikonfirmasi+di-cite, bid/ask PRICE_TAG terkonfirmasi+di-cite diterima; harga tanpa konfirmasi tetap ditolak (section, cite salah, follow_up).
- `tests/unit/real-image-eval.test.ts` (+1, fetch-mock lewat runner/SDK/ledger): R08 dua panel — aturan observer terkirim, flag + uncertainty + aturan satu panel di request tutor, satu follow_up, truth tidak terkirim. **Membuktikan plumbing, bukan kepatuhan model.**
- 5 test baru gagal pada source `5ce556a`; invarian validator lolos di keduanya (memang tidak diubah).
- Pin yang diperbarui jujur: versi ta3-o3/ta3-p10, hash observer baru; contoh "versi berbeda" di ta3-eval diganti nilai lain karena `ta3-o3` kini versi aktif.

## Checks
Unit 424, DB 81, lint, typecheck, build (4 trace). E2E 40 lolos pada source yang sama (setelahnya hanya file test berubah).

## Batas bukti
- Observer menentukan panel/jenis label dari gambar; aturan prompt tidak menjamin model mematuhinya. Validator tidak memeriksa "tidak menganalisis gabungan panel" — itu review isi.
- Hasil R06/R08 (ta3-o2/ta3-p9) dan R04 PARTIAL tetap historis.
- **R07#1:** observer quality PARTIAL vs truth CLEAR (`quality_expected: false`, informatif; tutor menyebut pita overlay menutupi chart).

## ZIP audit (privat)
`evals/private/real-image/evidence-r07-r08.zip` (sha256 `cb8d6fc191d4ace7aade598ad4da6ca1c18efb6f57b50e97834b3fe149533fde`): unit JSON asli R07#1 + R08#1 (byte-identik), `manifest.rev2.frozen.json`, `SOURCES.md` (sumber + sha256). Diperiksa: hash cocok, tanpa gambar/credential/.env/output INVALID.

## Review independen (Codex, `448feb7`)
[REAL-IMAGE-SINGLE-PANEL-INDEPENDENT-REVIEW](REAL-IMAGE-SINGLE-PANEL-INDEPENDENT-REVIEW.md): implementasi **CLOSED offline**; tidak ada perubahan kode tambahan. Codex mereproduksi 7 test baru + 16 pembanding (23/23); pada baseline 4 dari 7 gagal (test fetch-mock tidak dijalankan ulang). Batas yang dicatat: aturan satu panel aktif hanya bila observer mengisi `needs_clarification` true — bergantung pada konsistensi output observer, **bukan deteksi multi-panel deterministik**; jenis label tetap instruksi, bukan pemeriksaan posisi di validator; body tutor identik hanya pada observation beku yang sama. Audit ZIP `evidence-r07-r08.zip` belum dilakukan (belum diunggah). Klaim repeat R01 berikutnya harus memisahkan repeat profil lama (ta3-o2/ta3-p9) dari profil baru (ta3-o3/ta3-p10).
