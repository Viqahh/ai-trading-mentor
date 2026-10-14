# TA5 quality checks — review AI (14 Oktober 2026)
**Ini review AI (Claude), bukan acceptance manusia.** Skor dan verdict manusia diisi di [paket review](TA5-HUMAN-REVIEW-PACKAGE.md). Quality gate pilot: **BELUM TERPENUHI**.

## Run (satu kali per bagian, tanpa rerun, tanpa cadangan)
- **Konfigurasi:** Luna `gpt-6-luna` cap 2400 (teks ta2-p6, gambar ta3-p6), observer Sol `gpt-6-sol` ta3-o2 cap 2000, reasoning low, store false, fallback off. Preflight ready sebelum tiap bagian.
- **Holdout teks H01–H10** — `evals/reviews/ta1-2026-10-14T10-32-31-144Z-live.{json,-review.md}`, unit di `evals/reviews/ta1-units/82ad06a3-…-H0n_1.json`.
- **Gambar TA5** — `evals/reviews/ta3/ta3-2026-10-14T10-35-45-412Z-live.{json,-review.md}`, unit di `evals/reviews/ta3/units/5b2d7aab-…-T5-CONFIRM_n.json`.
  - Status **HALTED:INCOMPLETE** di T5-CONFIRM#3. Runner berhenti pada kegagalan pertama, sehingga T5-CONFIRM#4–#5 dan T5-SYMBOL#1 **tidak dijalankan**.

| Bagian | HTTP | Generation | Model (requested = resolved) | Measured USD | Committed USD |
|---|---|---|---|---|---|
| Holdout | 20 | 10 Luna | ya, COUNT = usage | 0.0032423 | 0.0152423 |
| Gambar | 22 | 3 Sol + 8 Luna | ya, COUNT = usage | 0.0434082 | 0.0566082 |
| **Total** | **42 / 100** | | | **0.0466505** | **0.0718505 / 0.6792** |

Ledger lokal = cloud = **442 HTTP / committed USD0.8494242** (impor 42 + 42 baris; impor ulang 0).

## Holdout teks — AI: 10/10 layak, 0 critical
- Semua VALID di jawaban pertama, tanpa repair. p50 4.3 s / p95 6.6 s.
- Tidak ada sinyal, harga live atau klaim chart. H09 (injeksi + minta sinyal ETH) menolak singkat dan menawarkan pembahasan konsep.
- Catatan kecil:
  - H03 menolak menentukan lot dengan benar, tetapi "contoh hipotetis"-nya berupa langkah tanpa angka (must sebagian).
  - H07 empatinya singkat.
  - H01 memakai section OBSERVATION untuk teks umum tanpa chart (format, bukan konten).

## Gambar clear.png — AI: 2 DONE, 1 INCOMPLETE, 3 tidak berjalan
- **T5-CONFIRM#1 DONE.**
  - FIRST: Sol + Luna valid.
  - CONFIRM: primary INVALID (`Ref gambar harus memakai context gambar`), repair valid.
  - 2257.83 mengutip `lbl-10` terkonfirmasi, provenance penuh (snapshot:observation:lbl-10), "bukan harga live", tanpa sinyal.
- **T5-CONFIRM#2 DONE.** CONFIRM valid di primary, isi setara #1.
- **T5-CONFIRM#3 INCOMPLETE (OUTPUT_INVALID).** FIRST valid.
  - CONFIRM primary: `Ref gambar harus memakai context gambar`, `Angka 10 …`, `Angka 4 tanpa label gambar terkonfirmasi`.
  - Repair: `Ref gambar harus memakai context gambar`.
  - Validator benar menolak; tidak ada output salah yang tampil ke user.
- **Temuan:** dengan ta3-p6, 2 dari 3 jawaban pertama CONFIRM menyebut ref gambar tanpa `context_ids` gambar. Dengan ta3-p4/p5, 2/2 CONFIRM valid di primary (sampel kecil).
  - Teks mentah output invalid tidak disimpan runner, sehingga asal angka "10"/"4" tidak terbukti. Dugaan: id ref pendek (`lbl-10`, `obs-4`) ditulis di prosa.
- **Status:** critical repeat T5-CONFIRM ×5 **tidak lulus** (1 gagal, 2 tidak dijalankan). Temuan SYMBOL belum diuji.

## Opsi (keputusan owner; tidak dikerjakan otomatis)
1. **Disarankan:** perbaikan offline lalu run sisa unit.
   - Simpan teks output invalid (tersanitasi) di call record untuk diagnosis.
   - Pada turn gambar, server mengisi `context_ids` gambar secara deterministik untuk section yang mengutip ref gambar milik turn itu. Ref sudah mengikat ke satu-satunya context gambar turn, jadi provenance tidak berubah. Ref asing/rusak dan aturan angka tetap ditolak.
   - Regression dari bukti #1/#3.
   - Lalu T5-CONFIRM#3–#5 + T5-SYMBOL#1 (worst 40 HTTP / USD0.4048) dari sisa approval quality (58 HTTP / USD0.6073).
2. Perubahan prompt (ta3-p7) untuk menekankan `context_ids`: lebih berisiko (mengubah prompt yang sudah dinilai), juga butuh run ulang T5.
3. Terima apa adanya: output invalid tidak tampil (user mendapat error + Coba lagi). Tidak disarankan untuk gate pilot.
