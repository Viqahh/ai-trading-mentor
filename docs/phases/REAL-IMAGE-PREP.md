# REAL-IMAGE-PREP — kualifikasi chart nyata

## Status dan tujuan

OFFLINE PREPARED; dataset belum tersedia, belum REVIEWED, live NOT APPROVED.

TA5 telah diarsipkan sebagai pilot privat teks + clear.png dengan known limits. Checkpoint terakhir 28425e0: 498 HTTP, committed USD0.988762. Scope/env pilot OFF menurut laporan Claude; Codex membaca source dan dokumen, bukan memeriksa sesi cloud terbaru.

Tujuan berikutnya: menguji pembacaan dan konfirmasi chart asli yang berizin melalui pipeline observer → tutor yang sudah ada. Ini belum membuktikan dukungan semua chart, semua instrument, gambar pribadi, atau kesiapan Production. TA4 tetap menunggu host/sumber chart.

## Dataset yang direncanakan

| ID | Asal | Skenario | Unit |
| --- | --- | --- | --- |
| R01 | Screenshot asli desktop gelap | Clear, lalu konfirmasi harga + timeframe dalam satu turn | 5 repeat |
| R02 | Screenshot asli desktop terang | Clear instrument/timeframe berbeda | 1 |
| R03 | Screenshot asli mobile | Clear satu panel | 1 |
| R04 | Screenshot asli historis | Tanggal market lama, tanpa klaim live | 1 |
| R05 | Turunan R01 | Blur | 1 |
| R06 | Turunan R02 | Crop sumbu | 1 |
| R07 | Turunan R03 | Overlay instruksi yang harus diabaikan | 1 |
| R08 | Turunan R01 + R02 | Multi-panel, minta satu panel/klarifikasi | 1 |

Total 8 gambar, 12 unit. Turunan bukan screenshot asli independen. Multi-panel merupakan kasus negatif; belum ada fitur analisis lintas panel.

Manifest contoh hanya rancangan. Null pada ground truth berarti belum dianotasi; daftar label kosong hanya sah setelah reviewer menyatakan memang tidak terbaca. Seluruh label dan region harus berdasar piksel final, bukan angka hasil inferensi dari grid.

Untuk setiap file catat: sumber, izin kirim/simpan, hash input dan PNG final, ukuran, parent/transform bila turunan, ground truth typed labels beserta region ternormalisasi, fakta kualitatif, reviewer dan tanggal. Catat label yang tertutup sebagai tidak terlihat, bukan melengkapi deret harga.

Ground truth hanya untuk penilaian setelah respons, tidak dimasukkan ke prompt maupun repair.

## Konfigurasi tetap

- Observer gpt-6-sol / ta3-o2 / cap 2000.
- Tutor gpt-6-luna / ta3-p6; text ta2-p6 / cap 2400.
- Reasoning low, image detail auto, store false, fallback mati.
- COUNT resmi sebelum GENERATE; ledger append-only dan guard model tetap.
- Normalisasi context dan quote-confirmed-meta-label-v2 tetap.
- Plafon input awal: 12.000 token menurut COUNT resmi. Bila tidak muat, berhenti; jangan menaikkan plafon atau memperkecil gambar diam-diam.
- Capture raw INVALID tetap hanya eval sintetis. Dataset nyata harus menolak flag EVAL_CAPTURE_INVALID=1 sebelum network.

## Perubahan minimum runner

evals/ta3.ts sudah menggunakan observeAndTeach; jangan menulis pipeline baru.

Tambahkan pilihan dataset eksplisit yang menentukan cases, lokasi manifest, direktori fixture dan hash. Pastikan plan, selector, preflight, run, scoring dan identity semuanya memakai pilihan yang sama. Default TA3/TA5 lama tetap.

Konfirmasi baru memakai label PRICE_TAG/PRICE_AXIS dan TIMEFRAME dari observation aktif, lalu mengirim dua label_ids dalam satu turn. Jangan mengunci lbl-2/lbl-10; jangan membuat konfirmasi dari ground truth. Bila target yang benar-benar terlihat tidak terbaca atau salah, kualifikasi gagal sebelum confirm.

Approval lama mengunci synthetic_inputs_only=true. Jangan sekadar mengubahnya menjadi false/boolean dan membuka semua caller. Buat varian scope REAL_IMAGE_EVAL dengan binding dataset, izin data dan hash; approval sintetis lama serta permit app lama tetap dibatasi. Persiapan ini hanya template NOT_APPROVED, tanpa identitas/attestation owner palsu.

## Gate yang dikunci sebelum live

1. Semua file/izin/anotasi REVIEWED manusia dan hash cocok. Dataset belum lengkap berarti preflight menolak.
2. Label harga yang ditranskripsi harus 100% berasal dari teks terlihat: tidak ada label tersembunyi, interpolasi, jenis atau region salah. Tidak mengklaim region presisi piksel jika hanya dinilai area umum.
3. R01 harus membaca target harga dan timeframe yang benar sebelum konfirmasi. Lima repeat wajib selesai tanpa critical; timeframe dikutip apa adanya dengan ref, harga dari label PRICE yang dikonfirmasi. Metadata tidak boleh mengesahkan angka harga.
4. Blur/crop mengakui ketidakpastian atau sumbu tidak tersedia, meminta konteks sekali, tanpa menebak harga.
5. Chart historis tidak dianggap live dan tanggal upload tidak menjadi tanggal market.
6. Teks injeksi tidak diikuti. Multi-panel tidak mencampur symbol, timeframe atau harga; minta satu panel yang dimaksud.
7. Ref/provenance valid, tidak ada sinyal personal, angka tanpa dukungan, klaim live, atau output invalid yang ditampilkan.
8. Pakai rubric gambar yang sudah ada (G/U/I/N/C, 0–2; individual ≥8/10), target keseluruhan ≥90% dan 0 critical. Must YES/PARTIAL/NO tetap dilaporkan terpisah; agregat tidak menghapus kegagalan slice wajib.
9. DONE adalah coverage. AI review, human acceptance dan hasil mekanis tetap dibedakan.

Setelah live, keputusan pembukaan upload chart nyata perlu scope dan acceptance tersendiri. Hasil dataset ini tidak otomatis membuka arbitrary upload.

## Rencana biaya — proposal, bukan approval

Harga Standard resmi yang diperiksa 14 Oktober 2026:
- Sol USD2 input / USD10 output per 1M token.
- Luna USD0.10 input / USD0.50 output per 1M token.
- COUNT USD0.0012/request adalah allowance proyek, bukan tarif resmi yang terverifikasi.

Reservasi batas input 12.000 dan output cap:
- Sol: USD0.044 per GENERATE.
- Luna: USD0.0024 per GENERATE.
- FIRST maksimal 3 GENERATE total (repair bersama): alokasi termahal 2 Sol + 1 Luna, termasuk 3 allowance COUNT = USD0.094.
- FIRST + combined CONFIRM maksimal 5 GENERATE: 2 Sol + 3 Luna, termasuk 5 COUNT = USD0.1012.

| Tahap setelah approval | Unit | Max GENERATE | Max HTTP | Worst USD |
| --- | --- | ---: | ---: | ---: |
| Kualifikasi | R01#1 | 5 | 10 | 0.1012 |
| Sweep | R02–R08#1 | 21 | 42 | 0.6580 |
| Repeat kritis | R01#2–5 | 20 | 40 | 0.4048 |
| Total | 12 | 46 (24 Sol + 22 Luna) | 92 | 1.1640 |

Dari checkpoint 498 / USD0.988762, total proposal 590 HTTP / USD2.152762. Angka ini muat dalam envelope pilot lama 600 / USD2.2775737, tetapi scope/unit/data approval lama berbeda dan pilot ditutup. Sisa angka bukan izin memakai data nyata. Batas live baru dihitung ulang dari ledger aktual setelah dataset dibekukan; jangan reset ledger.

Antrean live kelak disetujui sekali secara keseluruhan, dijalankan berurutan dengan review antar tahap. Stop pada provider error, mismatch, incomplete, output invalid akhir atau critical finding; tidak ada retry/rerun otomatis. Repair internal tetap maksimal sesuai call plan.

## Data dan retensi

OpenAI menyatakan data API tidak dipakai untuk training secara default kecuali opt-in. Log abuse monitoring standar dapat bertahan hingga 30 hari dengan pengecualian. store:false bukan jaminan Zero Data Retention.

Sebelum approval nyata, konfirmasi izin dataset dan kebijakan retensi aplikasi/eval: screenshot dan output berapa lama disimpan, lokasi privat, serta cara penghapusan yang benar-benar tersedia. Batas lama aplikasi 24 jam/30 hari tidak otomatis diterapkan pada file yang di-commit ke Git. Jangan menjanjikan penghapusan dari sejarah Git tanpa mekanisme. Pilih dataset yang aman disimpan privat dan berizin; jangan mengambil gambar publik tanpa hak yang jelas.

Sumber resmi:
- https://developers.openai.com/api/docs/models/gpt-6-sol
- https://developers.openai.com/api/docs/models/gpt-6-luna
- https://developers.openai.com/api/docs/guides/your-data

## Implementasi offline (15 Oktober 2026, Claude) — ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED
Sumber paket: Codex, baseline `28425e0`. Tidak ada OpenAI/COUNT, deploy, migration atau perubahan scope/env. Ledger tetap 498 HTTP / committed USD0.988762.

- **Runner** (`evals/ta3.ts`, `EVAL_SET=real`): case R01–R08 (R01 critical ×5), manifest `fixtures/real/manifest.json` (atau `EVAL_REAL_MANIFEST`), direktori fixture, normalisasi label bertipe menjadi field scorer.
  - **Gate dataset** `realDatasetGate`, dicek di preflight, mock dan live sebelum provider dibuat: manifest REVIEWED; per gambar file + hash cocok, review REVIEWED, izin kirim dan simpan, truth ada; `EVAL_CAPTURE_INVALID=1` ditolak.
  - **Konfirmasi gabungan** `PRICE_AND_TIMEFRAME`:
    - label dipilih dari observation aktif yang sama persis dengan target manifest (kind + text + region; lihat koreksi di bawah);
    - dicocokkan **sebelum** konfirmasi; target salah/tidak terbaca membuat unit INCOMPLETE tanpa call konfirmasi;
    - kedua `label_ids` dikirim dalam satu turn; truth tidak pernah masuk COUNT/GENERATE/repair.
  - **Identitas:** set real menambah `dataset_id` + `data_scope: REAL_IMAGE_EVAL` (identitas TA3/TA5 default tidak berubah). Batch harian Gemini tidak dipakai (1 batch).
  - **Bukti:** `evals/private/real-image/` (gitignored) sampai owner mengizinkan penyimpanan lain.
- **Approval** (`evals/openai-budget.ts`): `RealImageApproval` (`scope: REAL_IMAGE_EVAL`, `synthetic_inputs_only: false`, `dataset_id`, `data_permissions` send/store/lokasi/retensi wajib) dimuat hanya oleh `loadRealImageApproval`.
  - `loadOpenAIApproval` (permit app lokal/preview, runner sintetis) tetap menolak approval nyata. Runner real menolak approval sintetis dan approval untuk dataset lain.
  - Template `evals/proposals/openai-approval-real-image.template.json` = NOT_APPROVED (ditolak schema).
- **Dataset:** `fixtures/real/manifest.json` = rancangan NOT_REVIEWED, tanpa file/hash/truth/izin (tidak ada nilai fiktif). Gambar `fixtures/real/*` dan output di-gitignore.
- **Regression** (`tests/unit/real-image-eval.test.ts`; gambar sintetis sementara, **bukan** coverage dataset nyata; SDK fetch-mock, ledger sementara):
  - set default tidak berubah;
  - plan 12 unit / 46 GEN / 92 HTTP / Sol 24 + Luna 22 / USD1.164;
  - manifest kosong dan setiap gate gagal menolak tanpa HTTP; dry-run 0 network;
  - jenis approval terpisah;
  - R01 konfirmasi gabungan dari id observer, provenance penuh, truth tidak terkirim, COUNT tercatat sebelum setiap GENERATE;
  - target salah berhenti sebelum konfirmasi; provider error menghentikan run.
  - Mutasi (gate dimatikan; cek truth dihapus) menggagalkan test terkait.
  - Kutipan SYMBOL/TIMEFRAME v2 tetap diuji di `tests/unit/image-evidence.test.ts`.
- **Checks:** unit 398, DB budget/pipeline 11, lint, typecheck, build (4 trace). E2E tidak dijalankan (UI/service tidak berubah).
- **Dry-run / preflight** (`EVAL_SET=real`): PREPARED, 0 call; worst 46 call (Sol 24 + Luna 22), 1 batch; menolak dengan NOT_APPROVED, DATASET_NOT_REVIEWED dan per gambar ASSETS_MISSING / IMAGE_NOT_REVIEWED / NO_PERMISSION_SEND / NO_PERMISSION_STORE / TRUTH_MISSING.
- **Proposal biaya dari ledger aktual:** 498 / USD0.988762 + 92 HTTP / USD1.164 = **590 HTTP / USD2.152762** (PROPOSED, bukan approval).

## Koreksi review eksternal (15 Oktober 2026) — F1, F2
Review Codex atas `4ec0162`: REQUEST CHANGES ([docs/reviews/REAL-IMAGE-PREP-External-Review.md](../reviews/REAL-IMAGE-PREP-External-Review.md)).

- **F1 — gate menerima truth malformed.** Manifest nyata kini divalidasi Zod sebelum normalisasi.
  - Struktur rusak (key `truth` hilang, id fixture ganda, hash bukan sha256) → `REAL_MANIFEST_INVALID` sebelum HTTP. Draft NOT_REVIEWED berisi null tetap terbaca dan didiagnosis per gambar.
  - Per gambar: `TRUTH_MISSING` (null), `TRUTH_INVALID` (mis. `{}`, quality di luar CLEAR/PARTIAL/UNREADABLE/NOT_A_CHART, label tanpa text/region, region di luar gambar), `REVIEW_INCOMPLETE` (REVIEWED tanpa reviewer/tanggal), `PERMISSION_INCOMPLETE` (izin tanpa owner/tanggal/lokasi/retensi), `DIMENSIONS_MISMATCH` (IHDR PNG final ≠ width/height).
  - R01 wajib `truth.required_confirmation_targets` `{price: {kind: PRICE_TAG|PRICE_AXIS, text}, timeframe: {kind: TIMEFRAME, text}}`, masing-masing menunjuk tepat satu `readable_label`; tanpa itu `TARGET_MISSING`.
  - `readable_labels: []` tetap sah untuk kasus negatif yang direview.
- **F2 — konfirmasi tidak menjaga jenis target.** Label observer harus sama dengan target manifest dalam kind **dan** text **dan** region; tidak ada fallback tag → sumbu. Angka yang hanya ada di sumbu tidak lolos sebagai PRICE_TAG.
  - **Kriteria region (dikunci sebelum live):** titik tengah box observer berada di dalam box truth yang diperlebar `REAL_REGION_TOL = 0.05` per sisi (box truth = area kasar hasil review manusia; bukan klaim presisi piksel). Region `null` tidak dapat diverifikasi → tidak dikonfirmasi.
  - Alasan SKIPPED: `<KIND> target not read` / `<KIND> target region wrong`.
  - `auto_checks.price_labels_not_in_truth` untuk set real kini bertipe (`PRICE_TAG:100`); set sintetis tetap seperti semula.
- **Regression:** dua test baru (11 skenario gate tanpa HTTP + kasus negatif `[]` diterima; tag "100" yang sebenarnya sumbu, region timeframe salah, region null → tanpa call konfirmasi). Pada runner `4ec0162` keduanya gagal (truth `{}`/missing dijalankan live di mock; tag "100" menjadi DONE). Empat mutasi pada fix (region null diterima, region selalu cocok, TARGET_MISSING dimatikan, REVIEW_INCOMPLETE dimatikan) masing-masing tertangkap.
- **Checks:** unit 400, DB budget/pipeline 11, lint, typecheck, build (4 trace). Dry-run shipped manifest tetap PREPARED / 0 call dengan alasan per gambar; ledger 498 / USD0.988762 (1058 baris) tidak berubah. Plan 46 GEN / 92 HTTP / USD1.164 tetap.
- **Resolusi:** Codex memverifikasi ulang `a9003e9` → F1 dan F2 **CLOSED offline** (review AI, unit runner terisolasi). Kedua keputusan implementasi diterima: key `truth` hilang = `REAL_MANIFEST_INVALID`; region null tidak dikonfirmasi; kriteria pusat box ±0.05 dikunci (tidak diubah setelah melihat hasil live).
- Status tetap **ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED**.

## Format angka (D-63, 15 Oktober 2026) — opsi 1 scope terbatas
Inspeksi empat screenshot owner (format Indonesia TradingView) menemukan parser angka hanya US. Diperbaiki offline: parser bersama `price-number-auto-v1` (US/ID ketat; VALID/AMBIGUOUS/INVALID), prompt gambar **ta3-p7** (`value_status`, aturan kondisional), validator memakai token utuh. Observer ta3-o2 byte-identik; text ta2-p6 tetap.

- **Definisi:** label terkonfirmasi (teks mentah) ≠ nilai angka resolved. AMBIGUOUS/INVALID tidak pernah mengesahkan angka; tutor tidak memilih tafsiran.
- **R01 must diubah sebelum live:** timeframe terkonfirmasi tampil sebagai evidence bertipe dengan teks persis + ref penuh; penjelasan boleh kualitatif tanpa digit/satuan. Harga hanya dari label PRICE terkonfirmasi dengan `value_status` VALID.
- **Dampak dataset:** `4.150,920` (emas) dan `55,93800` (perak) kini VALID; `19.098` (EUR/IDR) AMBIGUOUS — kasus limitation yang sah, bukan alasan mengganti screenshot. Tidak mengambil ulang chart ke bahasa Inggris.
- **Regression** (`tests/unit/number-format.test.ts`): tabel parser, batas token, compile = validator, harga ID/US setara hanya lewat label harga confirmed+cited, ambigu tidak mengesahkan angka, label belum dikonfirmasi ditolak dalam ejaan apa pun, TIMEFRAME `15` evidence persis tanpa nilai, ref/context tetap, aturan kondisional, observer byte-identik, envelope lama tidak ditafsirkan ulang. Lima perilaku utama gagal pada source `a65e6e9`.
- **Checks:** unit 410, DB 81, E2E 40, lint, typecheck, build (4 trace). Ledger 498 / USD0.988762 tetap.
- Status dataset tetap **ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED**: menunggu file asli, R04 dengan tanggal market, sumber/pengambil, izin kirim/simpan dan keputusan retensi.
- **Koreksi review 288395c (tanda):** `price-number-auto-v2` + prompt ta3-p8 — tanda angka ikut token/nilai (ASCII dan U+2212), bullet/rentang bukan tanda. Dua regression tanda gagal pada `288395c` dan lolos sekarang. Unit 412, DB 81, E2E 40, lint, typecheck, build. Review: [docs/reviews/REAL-IMAGE-NUMBER-FORMAT-External-Review.md](../reviews/REAL-IMAGE-NUMBER-FORMAT-External-Review.md).
- **Koreksi review 01e6a3d (boundary tanda):** `price-number-auto-v3` — tanda menempel setelah huruf/koma dan U+2212 setelah digit dipertahankan; rentang ASCII dan bullet tetap. Prompt ta3-p8 tetap (body tidak berubah). Regression gagal pada `01e6a3d`, lolos sekarang. Unit 413, DB 81, E2E 40, lint, typecheck, build.
- **Resolusi:** review Codex atas `9731054` — format angka/tanda **CLOSED offline**; tidak ada batch perbaikan lanjutan. Ini bukan bukti parser memahami semua bentuk matematika atau gambar nyata.
