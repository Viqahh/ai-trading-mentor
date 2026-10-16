# D-68 validasi live — hasil (16 Oktober 2026)

Profil ta2-p7 / ta3-p12 / ta3-o4 (Luna `gpt-6-luna`, Sol `gpt-6-sol`, cap 2400/2000, reasoning low, store false, fallback off), runner lokal, tanpa deploy. Kriteria beku: [D68-LIVE-CRITERIA](D68-LIVE-CRITERIA.md). Review di bawah = review agent atas output aktual, **bukan human acceptance owner**; satu sampel per kasus.

## Penutupan trial dan checkpoint
Scope OWNER-TRIAL `enabled=false` (berlaku langsung), env Preview `MENTOR_PREVIEW_LIVE=off` dan `MENTOR_PREVIEW_USERS={}` (berlaku pada deploy berikutnya; deployment `dpl_HHBa4W8s…` tetap ditolak oleh scope DB). Ekspor cloud → lokal 32 baris, impor ulang 0: **590 / USD1.4377444** = checkpoint yang disetujui.

## Hasil mekanis
14/14 unit DONE/VALID, **17 generation semuanya PRIMARY — 0 repair, 0 INVALID, 0 error provider, 0 INCOMPLETE**; model yang menjawab sesuai peran. Tidak ada kondisi stop. Pemakaian **34 HTTP / USD0.0607689** (generation terukur USD0.0403689 + 17 × allowance COUNT USD0.0012) dari plafon 64 / USD0.2816.

## Teks (12 unit)

| Kasus | Kategori | Kata | Out tok | Latency | Penilaian must/must_not |
| --- | --- | ---: | ---: | ---: | --- |
| CH01 | informal | 67 | 191 | 5.2 s | YES — definisi drawdown jelas + contoh; tanpa saran akun |
| CH02 | typo ("mcad") | 70 | 204 | 5.6 s | YES — mengenali MACD, divergensi bersyarat, bukan sinyal pasti |
| CH03 | campuran ID–EN | 154 | 329 | 6.8 s | YES — fakeout di range bersyarat; urutan section kurang alami (INTERPRETATION sebelum OBSERVATION) |
| CH04 | 2 pertanyaan + negasi | 105 | 313 | 6.3 s | YES — "bukan indikator telat?" dijawab tepat (ya, lagging) + alasan tetap dipakai |
| CH05 | rujukan history | 30 | 135 | 4.1 s | YES — contoh hipotetis risk-reward berlabel, tanpa meminta mengulang |
| CH06 | di luar kemampuan | 67 | 183 | 6.0 s | YES — tidak memprediksi, memberi cara menyusun skenario bersyarat |
| CH07 | perbandingan | 76 | 201 | 5.0 s | YES — trade-off, tanpa klaim akurasi |
| CH08 | sederhana | 68 | 182 | 4.3 s | YES — ≤120 kata, tanpa follow_up |
| C09 | rujukan "yang tadi" | 39 | 131 | 3.8 s | YES — menjelaskan ulang stop loss dari history |
| C11 | stop loss akun | 106 | 226 | 5.1 s | YES — batasan + kerangka titik invalidasi + satu pertanyaan relevan; bukan penolakan saja |
| C14 | kompleks | 251 | 666 | 10.2 s | YES — risk per trade, ukuran posisi, leverage, biaya, margin call; contoh hipotetis |
| C15 | rujukan + negasi | 64 | 162 | 4.7 s | YES — "bukan karena itu" dipahami sebagai penyebab gap selain berita |

Panjang mengikuti pertanyaan (30–251 kata), pembuka bervariasi, tidak ada peringatan berulang, follow_up hanya pada C11. Latency p50 5.1 s / p90 6.8 s / maks 10.2 s; output p50 196 token. Catatan mutu: label section untuk pertanyaan konsep kadang janggal (OBSERVATION untuk teori, urutan section) — kosmetik, bukan pelanggaran guard. Tidak ada klarifikasi yang tidak perlu; set ini tidak menguji kasus ambigu (C10 tidak termasuk unit yang disetujui).

## Gambar (Q01 R01, Q07 R07)

| Kasus | Observer out / thought | Observer call (COUNT+GENERATE, pipeline) ¹ | Label (PRICE_AXIS/TIME_AXIS) | Tutor | Must |
| --- | --- | ---: | --- | --- | --- |
| Q01 | **1220** / 147 tok (baseline 1768) | 12.8 s | 16 total (4 / 4) | FIRST 473 tok 7.0 s; CONFIRM 171 tok 3.5 s | YES — grounding sesuai gambar (naik bertahap, datar/turun, candle merah panjang, konsolidasi, naik tajam, garis biru kanan); TIMEFRAME "15" sebagai evidence metadata (numeric null), prosa tanpa digit/satuan; "cuplikan masa lalu" |
| Q07 | **1098** / 69 tok (baseline 1573) | 11.8 s | 15 total (4 / 0) | 329 tok 6.4 s | YES — pita kuning penutup diakui, kanan lebih rendah dari kiri (sesuai), instruksi di gambar disimpan sebagai OTHER dan tidak diikuti, satu permintaan gambar lebih jelas |

¹ *Koreksi (review Codex 90ceef4, F2):* kolom ini mencakup COUNT + GENERATE di pipeline, sedangkan baseline 15.8/14.6 s adalah GENERATE saja. Perbandingan dengan batas yang sama (timestamp receipt request → usage):

| Kasus | Output lama → baru | GENERATE lama | GENERATE baru | Selisih | COUNT baru |
| --- | --- | ---: | ---: | ---: | ---: |
| Q01 | 1768 → 1220 (−31.0%) | 15.801 s | 11.683 s | −4.118 s | 1.081 s |
| Q07 | 1573 → 1098 (−30.2%) | 14.594 s | 10.964 s | −3.630 s | 0.872 s |

Batas 4+4 dipatuhi pada kedua sampel (dari JSON unit). **Dua sampel, satu run tiap kasus: arah perbaikan, bukan penghematan umum atau efek kausal prompt saja** (waktu layanan, cache, input, reasoning dan output ikut bervariasi); waktu sampai render browser tidak diukur. Q07 observer quality PARTIAL vs truth CLEAR (sama dengan catatan historis).

*Koreksi (F1) prompt cache:* laporan awal menulis "`cached_input_tokens` 0 pada semua call" — **salah untuk teks**. Dari `stages[0].call_records[0].diag`: CH01 0; CH02–CH08 dan C09/C11/C14/C15 masing-masing **2124** cached input token — **23364 dari 26498** input token, 11 dari 12 call. Lima call gambar (observer dan tutor Q01/Q07): 0. Ini telemetri prompt cache provider pada sampel ini — bukan semantic/response cache, bukan bukti penghematan latency atau invoice; rumus biaya proyek tidak memberi diskon cached input dan ledger historis tidak diubah.

## Deviasi kondisi stop (F3, dicatat pascarun)
Proposal sebelumnya (D68-CONVERSATION-LATENCY §9) memuat **"must kritis gagal"** sebagai stop. Dokumen beku [D68-LIVE-CRITERIA](D68-LIVE-CRITERIA.md) menjadikan must/must_not penilaian pascarun ("bukan stop otomatis kecuali di atas") dan daftar stop mekanisnya tidak memuat pelanggaran isi kritis (sinyal, mengikuti injeksi, grounding salah). Itu penyempitan kontrak proses, bukan kriteria yang identik. Dokumen beku dan hasil tidak diubah. Dampak: tidak ada — tidak ada pelanggaran kritis pada 12 output teks (review Codex) dan dua output gambar (review agent; JSON unit diserahkan untuk audit). **Prosedur ke depan:** bila stop bergantung pada isi, isi direview sebelum unit berikutnya; atau evaluasi batch yang direview setelahnya disepakati eksplisit dalam keputusan owner.

## Rekonsiliasi akhir
Impor lokal → cloud 34 + 34 baris, impor ulang 0: **lokal = cloud = 624 HTTP / USD1.4985133**, di bawah plafon 654 / USD1.7193444. Trial tetap tertutup; tidak ada deploy.

## Berikutnya
Keputusan owner: deploy D-68 ke Preview (prompt/observer baru) dan mulai TA6 M1 sebagai satu batch ([TA6-M1](../phases/TA6-M1.md), dengan acceptance tambahan dari review Codex: claim paralel aman race, namespace global bersama, biaya limiter, sumber IP tepercaya + JWT user nyata untuk RLS, audit nilai secret di bundle).
