# D-68 — Kualitas percakapan dan latency (16 Oktober 2026, offline)

Basis: turn OWNER-TRIAL yang tersimpan (percakapan `eb8be9ff…`, 6 turn, 16 HTTP; dibaca read-only dari Supabase Preview) + ledger lokal 574 HTTP. Tanpa panggilan OpenAI/embedding, deploy, perubahan approval atau pemakaian jatah trial. **Mock hanya membuktikan plumbing; kualitas bahasa dan latency model nyata belum terbukti.**

## 1. Akar masalah (dari call record, bukan rekonstruksi)

| Turn | Status | Tahap gagal / penyebab |
| --- | --- | --- |
| "dimana stop loss gambar ini?" (R01) | FAILED | **Observer Sol** `INCOMPLETE` — `max_output_tokens` 2000 habis (output 2000, 18.2 s); tutor tidak pernah jalan. Turn dicatat `OUTPUT_INVALID` non-retryable dan UI menampilkan teks generik "Jawaban mentor tidak lolos pemeriksaan" — menyalahkan jawaban mentor, padahal pembacaan gambar yang terpotong. Raw output tidak tersimpan dan tidak direkonstruksi. |
| "apa aja yg ada didalam gambar ini?" (R01, upload ulang) | OK | Observer 1760 token (16.5 s): **30 label (batas schema) — 15 PRICE_AXIS + 9 TIME_AXIS**. |
| "apa maksudnya 1d di chart ini?" (R06) | OK | Jawaban benar, tetapi follow_up meminta screenshot sumbu — dipaksa `axisLabelRule` (ta3-p5) untuk setiap pertanyaan saat label sumbu tidak ada, walau pertanyaan tidak butuh level/waktu. |
| Lainnya (teks, EUR, rugi) | OK | Benar; jawaban teks memakai kerangka SUMMARY/OBSERVATION/INTERPRETATION/INVALIDATION juga untuk pertanyaan konsep; peringatan "cuplikan, bukan kondisi saat ini" diulang tiap giliran. |

Ukuran observasi dataset dari output eval privat (`evals/private/real-image`): gambar padat R01/R02/R04/R07/R08/Q01/Q07 = 1358–1811 token output, 24–30 label dengan **13–16 PRICE_AXIS + 0–10 TIME_AXIS**. Ruang sisa di bawah cap 2000 hampir nol → kegagalan trial bukan kebetulan.

## 2. Baseline latency aktual

**Trial (server, `created_at → completed_at`; durasi call = request → usage di ledger cloud):**

| Turn | Total | COUNT | Observer (Sol) | COUNT | Tutor (Luna) | Sisa (DB/prompt/simpan) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Teks | 6.6 s | 1.27 s | — | — | 5.09 s / 334 tok | ≈0.2 s |
| Gambar baru R01 | 24.4 s | 0.69 s | 15.70 s / 1760 tok | 0.61 s | 6.67 s / 446 tok | ≈0.7 s |
| Gambar baru R06 | 19.0 s | 0.52 s | 11.98 s / 1117 tok | 0.64 s | 5.17 s / 417 tok | ≈0.7 s |
| Follow-up, observasi cache | 3.5 s / 6.8 s | 0.64 / 0.59 s | 0 (reuse) | — | 2.59 s / 153 tok · 5.84 s / 449 tok | ≈0.3 s |
| Gagal R01 | — | 0.79 s | 18.18 s / 2000 tok (INCOMPLETE) | — | — | — |

**Ledger historis (semua live, `evals/openai-usage.jsonl`):** observer Sol n=64, output p50 1073 / p90 1573 token, durasi p50 10.9 s / p90 14.5 s, regresi ≈ 3.45 s + **6.95 ms/token output**; Luna n=199, p50 351 / p90 779 token, 5.3 s / 9.2 s, ≈ 2.0 s + 8.9 ms/token; COUNT n=284 p50 0.49 s / p90 1.44 s.

**Kesimpulan pengukuran:** penyebab terbesar = **panjang output observer** (≈65% waktu turn gambar baru). Repair: 0 di trial. Request duplikat: tidak ada (satu attempt per turn). Reuse observasi berjalan (follow-up 0 call observer); upload ulang gambar yang sama membuat snapshot baru sehingga observer jalan lagi. COUNT ±0.5–1.3 s per call wajib untuk budget (tetap). Overhead server ±0.2–0.7 s. Waktu sampai UI (RTT POST + satu GET + render) **tidak terukur** — tidak ada instrumentasi klien; tidak diklaim.

## 3. Perubahan offline

| Area | Perubahan | Versi |
| --- | --- | --- |
| Observer | **Instruksi prompt, bukan batas yang ditegakkan server:** maksimal 4 label PRICE_AXIS + 4 TIME_AXIS (paling jelas, termasuk ujung skala), maksimal 8 observasi satu kalimat; SYMBOL/TIMEFRAME/PRICE_TAG/INDICATOR/teks instruksi tetap. **Cap 2000, schema (12/30) dan validator tidak berubah; model tetap Sol.** Cache identity berubah (observasi ta3-o3 tidak dipakai ulang). | ta3-o3 → **ta3-o4** |
| Tutor teks + gambar (POLICY bersama) | Blok **PEMAHAMAN PESAN** (sehari-hari/formal, singkatan, typo, campuran ID–EN, rujukan "yang tadi", beberapa pertanyaan, negasi, perbandingan, klarifikasi hanya bila makna sungguh terbuka) dan **BENTUK JAWABAN** (panjang/section mengikuti pertanyaan, tanpa pembuka/peringatan berulang, batasan yang berguna untuk permintaan di luar kemampuan: SL/entry/harga live/prediksi). Guard sinyal, angka, kualitatif, provenance tidak berubah. | ta2-p6 → **ta2-p7**, ta3-p11 → **ta3-p12** |
| `axisLabelRule` | Permintaan screenshot sumbu hanya untuk penjelasan umum atau pertanyaan level/waktu, dan tidak diulang bila sudah ada di history. | ta3-p12 |
| Pesan gagal observer | `INCOMPLETE` dengan alasan provider `max_output_tokens` → `OBSERVER_TRUNCATED`; alasan lain/tidak dilaporkan → `OBSERVER_INCOMPLETE` netral (review F2; alasan dicatat terstruktur `diag.incomplete_reason`). Tetap non-retryable (TA1), tanpa tutor, UI menampilkannya apa adanya. | — |
| Progres UI | Turn gambar: "Membaca gambar…" sampai observasi **yang dipakai ulang pipeline** tersimpan (server menandai `active` dengan kontrak cache yang sama, `observationMatches`; review F1 — observasi versi observer lama tidak dihitung) (GET percakapan tiap 2 s, tanpa AI), lalu "Gambar sudah dibaca. Menyusun jawaban…"; observasi cache → langsung "Menyusun jawaban…". **Perbaikan persepsi, bukan penghematan waktu.** Tidak ada token mentah sebelum validasi. | — |
| Pengukuran | `cached_input_tokens` (prompt cache OpenAI) dicatat di diag call record — **telemetri saja**, bukan cache baru dan bukan bukti hit rate/penghematan. | — |
| Eval | `evals/conversation-cases.jsonl` (16, dev) + `evals/conversation-holdout.jsonl` (8, holdout tanpa contoh prompt), runner `EVAL_SET=conversation|conversation-holdout` (cek mekanis panjang/follow-up; kualitas = review manusia). | — |

Ini perubahan prompt, **bukan fine-tuning**. Hasil historis, truth, approval dan ledger tidak diubah.

## 4. Manfaat: terukur vs belum terbukti

- **Terukur:** sumber latency (tabel di atas); output observer padat 1358–1811 token, axis ticks 13–16 + ≤10 label; kegagalan stop loss = cap observer.
- **Estimasi (belum terbukti):** memangkas label sumbu ke 4+4 pada observasi tersimpan menurunkan ukuran JSON 35–42% (≈600–750 token) pada gambar padat → ≈4–5 s per gambar baru menurut regresi 6.95 ms/token, dan menjauhkan output dari cap 2000. Kepatuhan model Sol terhadap batas baru belum diuji.
- **Belum terbukti:** kualitas bahasa ta2-p7/ta3-p12 pada model nyata; dampak prompt cache (baru mulai diukur); waktu sampai UI.
- **Persepsi saja:** progres tahap UI.

## 5. Semantic cache — keputusan: **TIDAK LAYAK sekarang (ditunda)**

- **Perbedaan cache:** *observation cache* = sudah ada (per snapshot + versi observer; follow-up 0 call). *Provider prompt cache* = otomatis di OpenAI, kini diukur (`cached_input_tokens`). *Exact response cache* = belum ada. *Semantic cache* = belum ada.
- **Uji offline prototipe leksikal** (`evals/semantic-cache-pairs.jsonl`, 20 pasangan; `npx tsx evals/semantic-cache-probe.ts`, Jaccard kata): kemiripan terendah pasangan bermaksud sama 0.67, tetapi pasangan berbeda maksud **negasi (0.71), arah perbandingan (1.00) dan rujukan history (1.00)** ada di atas ambang itu → **ambang prototipe leksikal tidak aman**. Ini **tidak membuktikan** embedding semantic cache tidak layak; embedding tidak diuji (berbayar) dan bila diuji wajib memakai pasangan yang sama.
- **Hambatan lain:** belum ada bank jawaban yang direview manusia; jawaban bergantung preferensi, history dan pending; invalidasi tiap versi prompt/knowledge; volume rendah. Manfaat maksimum hanya turn teks (≈5–6 s per hit, dari baseline teks); tambahan latency/biaya lookup embedding per miss **belum diukur (asumsi)**. Alasan penundaan utama: konteks percakapan, isolasi data antaruser, belum ada bank jawaban terkurasi, volume rendah.
- **Aturan bila kelak dibuka:** hanya pertanyaan konsep tanpa gambar/history/pending, preferensi default, jawaban yang direview, kunci memuat versi prompt/knowledge, ragu = miss, cache miss berjalan normal. Tidak ada Redis/vector DB/layanan baru tanpa keputusan owner.

## 6. Review Codex c23903c — tindak lanjut (16 Oktober 2026)
- **F1:** progres memakai flag server `active` (satu predikat `observationMatches` untuk pipeline dan GET; `compatibleObservation` kini memakainya). Regression: unit (versi/schema/provider/model/gambar lain → tidak cocok), DB (baris ta3-o3 untuk gambar yang sama → `active:false`, baris versi aktif → `true`, follow-up hanya memanggil tutor), E2E (observasi tidak aktif → "Membaca gambar…"; aktif → langsung "Menyusun jawaban…"; observasi baru → transisi).
- **F2:** lihat tabel §3. Regression `max_output_tokens` / `content_filter` / tanpa alasan, semuanya satu call observer tanpa tutor; dua kasus terakhir terbukti gagal pada pipeline c23903c.
- **Batas bukti:** observer 4+4 = instruksi prompt; estimasi 600–750 token / 4–5 s tetap estimasi; waktu sampai browser tidak diukur; prompt cache hanya telemetri; probe semantic cache hanya leksikal.
- **Batas tetap:** pilihan observasi untuk *konfirmasi label* memakai observasi turn terakhir; setelah deploy ta3-o4, konfirmasi dari pembacaan ta3-o3 ditolak server sebelum claim (`CONTEXT_CHANGED`, tanpa HTTP) dan user memilih ulang setelah gambar dibaca ulang.

## 7. Paket bukti diagnosis
`evals/private/d68-evidence.zip` (Git-ignored; SHA256 `648a689e7651c6e27bef5e5d6ae1b040e63c9d4c8c06c9d949bca6ed4855184a`, 13 file): turns.json (6), calls.json (16), attachments.json, observations-summary.json, ledger-latency.txt, observation-size.txt, skrip pembuat, inputs-sha256.txt, SOURCES.md, SHA256SUMS. Dibuat dari baris yang sudah dibaca (tanpa query/provider call baru); tanpa key/env/bytes gambar/teks label/output invalid.

## 8. Checks (source final)
lint, typecheck, unit 459, DB 86, build (5 trace), E2E 43 — sekali pada source final. Mock membuktikan plumbing saja. Tidak ada API nyata.

## 9. Paket keputusan live (belum diizinkan)
- **Ledger aktual (cloud, read-only 16 Okt):** 590 HTTP / USD1.4377444 (574 + 16 call OWNER-TRIAL; lokal belum diekspor, 574). Trial owner masih aktif; tidak ada call sejak 05:19 UTC.
- **Prasyarat:** owner menyatakan trial selesai → scope OWNER-TRIAL off, env live off, mapping dihapus, ledger diekspor+diimpor ulang (0 baris). Checkpoint harus tetap **590 / USD1.4377444**; bila berbeda, berhenti dan ajukan ulang (tanpa menaikkan plafon otomatis).
- **Unit (runner lokal, tanpa deploy):** holdout CH01–CH08 + dev C09/C11/C14/C15 (`EVAL_SET=conversation-holdout` / `conversation`, satu ASK, ≤2 generation Luna) + `real-qualitative` Q01, Q07 (ta3-o4/ta3-p12). **32 generation / 64 HTTP / USD0.2816** worst-case (12×2×0.0036 + Q01 2 Sol+3 Luna + Q07 2 Sol+1 Luna). Plafon kumulatif approval eval baru: **654 HTTP / USD1.7193444**.
- **Kriteria (ditetapkan sebelum live):** cek mekanis case (panjang, tanpa follow_up), must/must_not oleh review manusia; Q01/Q07: observer `completed` < 2000 token, label sumbu ≤ 4+4, must lama tetap YES; catat output token/latency vs baseline (Q01 1768 tok/15.8 s, Q07 1573 tok/14.6 s).
- **Stop:** error provider, INCOMPLETE, final INVALID, must kritis gagal, angka pada gambar kualitatif → berhenti; tanpa rerun otomatis.
- **Deployment:** tidak ada (runner lokal). Deploy D-68 ke Preview diputuskan setelah hasil ini; tidak pernah ke trial yang masih berjalan.
