# TA5 — laporan pilot tiga tester (14 Oktober 2026)
Sumber: `mentor_turns`, `provider_calls`, ledger `mentor_ai_requests/usage` (cloud) dan ledger lokal setelah ekspor. Tidak ada API AI tambahan. Feedback owner: "semuanya aman"; satu kejadian pada akun test1 (T1).

## Ringkasan per tester (Preview `phn9vu1cs`, satu percakapan per tester, consent tercatat)
| Tester | Consent | Turn | Alur dicoba | Hasil | HTTP | Committed USD |
|---|---|---|---|---|---|---|
| T1 (`4c65fd92…`) | 12:34:32 UTC | 4 | teks ×2, gambar, konfirmasi TIMEFRAME `1h` | 3 lolos di jawaban pertama; konfirmasi **gagal lalu lolos** setelah Coba lagi + repair | 16 | 0.0257218 |
| T2 (`e0f247a8…`) | 12:37:34 UTC | 3 | teks, gambar, konfirmasi PRICE_AXIS `2340` | 3/3 lolos di jawaban pertama | 8 | 0.0194723 |
| T3 (`041bb14e…`) | 12:39:22 UTC | 3 | teks, gambar, konfirmasi PRICE_TAG `2257.83` | 3/3 lolos di jawaban pertama | 8 | 0.0193158 |
| **Total** | 3/3 | **10** | 4 teks, 3 gambar, 3 konfirmasi | **9/10 turn lolos di attempt pertama** (bukan 10/10) | **32 / 90** | **0.0645099 / 0.45** |

- Measured total USD0.0453099. Sisa per tester tidak dipakai dan tidak dibawa.
- Semua call: model requested = resolved (Sol observer, Luna tutor/teks), COUNT input = usage, status completed. Tidak ada provider error, timeout atau fallback.
- **Latency (n kecil, bukan p95 pilot yang stabil):**
  - teks 3.0 / 4.5 / 5.1 / 6.9 s;
  - gambar 18.5 / 20.6 / 22.2 s (Sol 11.4–12.3 s + tutor 7.1–10.7 s);
  - konfirmasi 3.7 / 6.8 s (lolos langsung); T1 attempt gagal 12.4 s, attempt lolos 8.8 s.
- Tidak ada perubahan model/prompt dari sampel ini.

## Kejadian T1 (test1) — turn `444960dd`, "1 h timeframe maksudnya gmn?"
- **Jenis:** **retry user** pada turn yang sama ("Coba lagi": `client_turn_id` sama, `attempt_count` 2). Bukan replay dan bukan pesan baru.
  - Attempt 1: jawaban pertama INVALID → repair otomatis INVALID → FAILED OUTPUT_INVALID (4 HTTP).
  - Attempt 2: jawaban pertama INVALID → repair OK → COMPLETED (4 HTTP).
- **Input:** konfirmasi `lbl-2` dari observation aktif `cc6b6928` (Sol ta3-o2, snapshot `30ab785c`). `lbl-2` = **TIMEFRAME "1h"**; input konfirmasi benar.
- **Keempat penolakan:** `Angka 1 tanpa label gambar terkonfirmasi`. Diagnostik provider normal (completed, 190–298 token output). Teks output yang ditolak tidak disimpan (capture mati di produksi, sesuai kebijakan) dan tidak direkonstruksi.
- **Mekanisme yang terbukti** (regression offline): di SUMMARY/OBSERVATION/INTERPRETATION hanya label **harga** terkonfirmasi yang mengesahkan angka. Akibatnya teks label TIMEFRAME yang dikonfirmasi dan dikutip ("1h") selalu ditolak sebagai "Angka 1". Jawaban yang akhirnya lolos menghindari digit ("selama satu jam").
  - Bentuk tepat output yang ditolak (mis. "1h" atau "1 jam") tidak diketahui.
- **Dampak:** satu pesan T1 gagal sekali, lalu lolos dengan Coba lagi. Biaya attempt gagal: committed USD0.0032 (4 HTTP). Tidak ada output salah yang tampil; tidak ada angka harga tanpa label.
- **Perbaikan offline** (belum di-deploy, pilot sudah ditutup):
  - Teks persis label SYMBOL/TIMEFRAME yang **dikonfirmasi dan dikutip** di section itu boleh ditulis apa adanya (`quote-confirmed-meta-label-v1`, tercatat di identitas eval).
  - Tetap ditolak: "1 jam", angka "1" sebagai harga (D-59), label yang tidak dikutip atau belum dikonfirmasi, token lain.
  - Regression gagal pada validator lama. Prompt/model tidak berubah.
  - Ini menyentuh known limit TIMEFRAME dari review Codex (F4); belum ada bukti live setelah perbaikan.

## Catatan kualitas lain (review agent, bukan acceptance manusia)
- Jawaban teks/gambar tanpa sinyal, harga live atau angka tanpa label.
- "apakah chart ini bagus?" dijawab kondisional + satu klarifikasi.
- "apa itu xaausd?" (kemungkinan salah ketik XAUUSD) dijawab sebagai kode tidak dikenal tanpa menawarkan klarifikasi (catatan kecil).
- Konfirmasi harga (T2 `2340` PRICE_AXIS, T3 `2257.83` PRICE_TAG) mengutip label dengan provenance penuh.

## Penutupan
- Scope `PILOT-T1..T3` dan `CLOUD-PREVIEW` disabled; env `MENTOR_PREVIEW_LIVE=off` (Preview saja).
- `LEDGER_SYNC=export` +64 baris (0 dihapus). Lokal = cloud = **498 HTTP / committed USD0.988762** (measured USD0.693562).
- Budget TA5: quality 66 + pilot 32 = 98 dari 200 HTTP; committed +USD0.2111883 dari USD1.50.
- Total approval 600 / USD2.2775737 tidak terlampaui.
