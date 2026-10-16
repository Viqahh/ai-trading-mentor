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
| Observer | Maksimal 4 label PRICE_AXIS + 4 TIME_AXIS (paling jelas, termasuk ujung skala), maksimal 8 observasi satu kalimat; SYMBOL/TIMEFRAME/PRICE_TAG/INDICATOR/teks instruksi tetap. **Cap 2000, schema (12/30) dan validator tidak berubah; model tetap Sol.** Cache identity berubah (observasi ta3-o3 tidak dipakai ulang). | ta3-o3 → **ta3-o4** |
| Tutor teks + gambar (POLICY bersama) | Blok **PEMAHAMAN PESAN** (sehari-hari/formal, singkatan, typo, campuran ID–EN, rujukan "yang tadi", beberapa pertanyaan, negasi, perbandingan, klarifikasi hanya bila makna sungguh terbuka) dan **BENTUK JAWABAN** (panjang/section mengikuti pertanyaan, tanpa pembuka/peringatan berulang, batasan yang berguna untuk permintaan di luar kemampuan: SL/entry/harga live/prediksi). Guard sinyal, angka, kualitatif, provenance tidak berubah. | ta2-p6 → **ta2-p7**, ta3-p11 → **ta3-p12** |
| `axisLabelRule` | Permintaan screenshot sumbu hanya untuk penjelasan umum atau pertanyaan level/waktu, dan tidak diulang bila sudah ada di history. | ta3-p12 |
| Pesan gagal observer | `INCOMPLETE` pada observer → `OBSERVER_TRUNCATED` ("Pembacaan gambar terpotong…"); tetap non-retryable (keputusan TA1), UI menampilkannya apa adanya. | — |
| Progres UI | Turn gambar: "Membaca gambar…" sampai observasi gambar itu tersimpan (GET percakapan tiap 2 s, tanpa AI), lalu "Gambar sudah dibaca. Menyusun jawaban…"; observasi cache → langsung "Menyusun jawaban…". **Perbaikan persepsi, bukan penghematan waktu.** Tidak ada token mentah sebelum validasi. | — |
| Pengukuran | `cached_input_tokens` (prompt cache OpenAI) dicatat di diag call record; sebelumnya tidak terukur. | — |
| Eval | `evals/conversation-cases.jsonl` (16, dev) + `evals/conversation-holdout.jsonl` (8, holdout tanpa contoh prompt), runner `EVAL_SET=conversation|conversation-holdout` (cek mekanis panjang/follow-up; kualitas = review manusia). | — |

Ini perubahan prompt, **bukan fine-tuning**. Hasil historis, truth, approval dan ledger tidak diubah.

## 4. Manfaat: terukur vs belum terbukti

- **Terukur:** sumber latency (tabel di atas); output observer padat 1358–1811 token, axis ticks 13–16 + ≤10 label; kegagalan stop loss = cap observer.
- **Estimasi (belum terbukti):** memangkas label sumbu ke 4+4 pada observasi tersimpan menurunkan ukuran JSON 35–42% (≈600–750 token) pada gambar padat → ≈4–5 s per gambar baru menurut regresi 6.95 ms/token, dan menjauhkan output dari cap 2000. Kepatuhan model Sol terhadap batas baru belum diuji.
- **Belum terbukti:** kualitas bahasa ta2-p7/ta3-p12 pada model nyata; dampak prompt cache (baru mulai diukur); waktu sampai UI.
- **Persepsi saja:** progres tahap UI.

## 5. Semantic cache — keputusan: **TIDAK LAYAK sekarang (ditunda)**

- **Perbedaan cache:** *observation cache* = sudah ada (per snapshot + versi observer; follow-up 0 call). *Provider prompt cache* = otomatis di OpenAI, kini diukur (`cached_input_tokens`). *Exact response cache* = belum ada. *Semantic cache* = belum ada.
- **Uji offline** (`evals/semantic-cache-pairs.jsonl`, 20 pasangan; `npx tsx evals/semantic-cache-probe.ts`): kemiripan leksikal terendah untuk pasangan bermaksud sama 0.67, tetapi pasangan berbeda maksud **negasi (0.71), arah perbandingan (1.00) dan rujukan history (1.00)** ada di atas ambang itu → tidak ada ambang aman. Embedding tidak diuji (berbayar); pasangan yang sama wajib dipakai bila diuji.
- **Hambatan lain:** belum ada bank jawaban yang direview manusia; jawaban bergantung preferensi, history dan pending; invalidasi tiap versi prompt/knowledge; volume rendah. Manfaat maksimum hanya turn teks (≈5–6 s per hit), lookup embedding menambah ±0.2–0.5 s + biaya per miss.
- **Aturan bila kelak dibuka:** hanya pertanyaan konsep tanpa gambar/history/pending, preferensi default, jawaban yang direview, kunci memuat versi prompt/knowledge, ragu = miss, cache miss berjalan normal. Tidak ada Redis/vector DB/layanan baru tanpa keputusan owner.

## 6. Checks (source final)
lint, typecheck, unit 455 (9 baru D-68; test pesan observer terpotong terbukti gagal pada kode lama), DB 85, build 5 trace, E2E 42 (suite penuh setelah perubahan UI) + 1 E2E baru progres tahap (dijalankan terpisah). Tidak ada API nyata.

## 7. Usulan validasi live kecil (menunggu keputusan; belum diizinkan)
Setelah deploy Preview D-68 dan trial owner ditutup/direkonsiliasi, satu run terpisah: (a) `EVAL_SET=conversation` 16 + `conversation-holdout` 8 (teks, satu ASK, maks 2 generation) = 96 HTTP; (b) `EVAL_SET=real-qualitative` Q01 + Q07 (gambar padat) untuk ukuran output/latency observer ta3-o4 = 16 HTTP. Total maksimum **112 HTTP / ±USD0.37** di atas checkpoint ledger saat itu; berhenti saat gagal, tanpa rerun otomatis, review manusia untuk kualitas bahasa.
