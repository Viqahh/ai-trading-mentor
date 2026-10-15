# Proposal MVP gambar nyata — kualitatif, satu panel, tanpa harga dari observer (OFFLINE, 15 Oktober 2026)

**Status: PROPOSED.** Belum implementasi, deploy, aktivasi atau live. Batch evaluasi REAL_IMAGE_EVAL ditutup tanpa API tambahan; seluruh hasil dan kegagalan historis dipertahankan. **Tidak ada klaim full qualification PASS.** Tidak ada prompt baru dan tidak ada heuristik posisi.

## Masalah yang ditutup kebijakan ini
Konfirmasi user hanya memeriksa label dicentang dari observation yang sama dan jenisnya termasuk `CONFIRMABLE` (`src/mentor/image-turn.ts` `checkConfirmation`); jenis label berasal dari observer dan **tidak diverifikasi**. Pada gambar nyata observer terbukti salah jenis (R06: spread `53,0` → PRICE_AXIS, juga pada ta3-o3). Reproduksi sintetis Codex: label salah jenis itu, setelah dicentang, mengesahkan angka harga di validator. Maka untuk gambar nyata, **angka observer tidak boleh menjadi harga terkonfirmasi**.

## Definisi
- **Gambar uji direview** = attachment yang hash PNG final-nya sama dengan `allowedImageSha256()` (clear.png, `src/mentor/core/local-live.ts`). Alur ini dipertahankan apa adanya.
- **Gambar nyata** = attachment lain. Satu sumber kebenaran di server (hash), bukan deteksi isi gambar.

## Perubahan minimum (rencana; satu helper, tanpa pipeline baru)
| Lapisan | Perubahan | File |
| --- | --- | --- |
| Server — kebijakan | Helper `priceConfirmable(attachmentSha)` = sama dengan hash gambar uji direview. Untuk gambar nyata, `checkConfirmation` menolak label PRICE_AXIS/PRICE_TAG (`INVALID_INPUT`, pesan jelas); SYMBOL/TIMEFRAME tetap boleh dikonfirmasi (metadata, tidak mengesahkan harga — D-59/v2). | `image-turn.ts` (+ `local-live.ts` dipakai ulang) |
| Server — data tutor | Tanpa perubahan prompt: untuk gambar nyata `confirmed_labels` tidak pernah memuat label harga, sehingga validator yang ada (angka di SUMMARY/OBSERVATION/INTERPRETATION hanya dari label harga terkonfirmasi yang di-cite) menolak setiap angka harga; angka label belum dikonfirmasi tetap ditolak di semua teks. | — (perilaku validator tetap) |
| Kontrak GET | `images[]` menambah `price_confirmable: boolean` dari server (UI tidak menghitung sendiri). | `service.ts`, DATA-CONTRACTS |
| UI | Untuk gambar nyata: daftar label menampilkan label harga sebagai **pembacaan saja** (tanpa centang), hanya symbol/timeframe yang bisa dicentang; teks singkat "Angka dari gambar ini hanya pembacaan, tidak dipakai sebagai harga." Petunjuk upload: kirim satu panel chart. Alur clear.png tidak berubah. | `ImageUI.tsx` |
| Multi-panel | Tetap ta3-o3/ta3-p10 (observer `needs_clarification` → tutor satu follow_up minta satu panel). Bergantung pada flag observer, bukan deteksi deterministik — dicatat sebagai limitation. | — |
| Permit live | Tidak berubah dalam proposal ini. Membuka upload gambar nyata ke OpenAI di app adalah keputusan aktivasi terpisah (scope, retensi, biaya), di luar MVP offline ini. | — |
| Retry/versi | Kebijakan baru diberi versi (mis. `real-image-qualitative-v1`) dan masuk identitas eval; turn lama tidak ditafsirkan ulang (fencing versi yang ada). | `image-turn.ts`, `evals/ta3.ts` |

## Dampak eval
- Kasus real R01 (konfirmasi harga + timeframe) tidak lagi sesuai kebijakan: diganti spesifikasi baru (mis. konfirmasi TIMEFRAME saja + jawaban kualitatif; upaya konfirmasi harga ditolak sebelum HTTP). Hasil R01 lama tetap historis; spesifikasi baru diberi identitas sendiri.
- Kriteria `price_labels_not_in_truth` tetap dicatat sebagai mutu observer (R06 tetap temuan), tetapi tidak lagi menjadi risiko angka yang ditampilkan karena angka observer tidak bisa dikonfirmasi.
- Evaluasi live baru (bila kelak diminta) memerlukan proposal, preflight dan keputusan owner terpisah.

## Acceptance criteria (offline, sebelum keputusan aktivasi)
1. Gambar nyata: konfirmasi PRICE_AXIS/PRICE_TAG ditolak server sebelum klaim/HTTP; SYMBOL/TIMEFRAME tetap bisa; reproduksi Codex (spread salah jenis dicentang) **tidak lagi** mengesahkan angka — ditolak di server.
2. Gambar nyata: jawaban tutor yang menyebut angka harga dari label ditolak validator (fetch-mock/plumbing); jawaban kualitatif dengan ref valid diterima.
3. Gambar uji clear.png: alur konfirmasi harga + E2E yang ada tetap lulus tanpa perubahan.
4. Multi-panel: observation dengan `needs_clarification` → aturan satu panel di request tutor (sudah ada regression); dicatat bukan deterministik.
5. UI: gambar nyata menampilkan label harga tanpa centang dan teks keterbatasan; E2E untuk gambar nyata (test double) + clear.png.
6. Prompt teks ta2-p6, observer ta3-o3 dan tutor ta3-p10 byte-identik (tidak ada perubahan prompt).
7. Dokumentasi: D-66, DATA-CONTRACTS (`price_confirmable`), known limitations (R04 PARTIAL, R06 spread, R07 quality, R08 historis, multi-panel bergantung flag, R01 profil baru 0/5 dinilai).

## Known limitations (tetap tercatat)
R04 PARTIAL (tanggal market tidak dibahas); R06 observer salah jenis spread (ta3-o2 dan ta3-o3); R07 quality PARTIAL vs CLEAR; R08 lama NO + atribusi volume; multi-panel bergantung `needs_clarification`; repeat R01 profil baru belum dinilai; tidak ada full qualification PASS.

## TA6 UI/UX (dapat direncanakan paralel)
Copy dan tata letak bagian label (pembacaan vs dapat dikonfirmasi), petunjuk upload satu panel, status klarifikasi panel, aksesibilitas daftar label di layar sempit. Tanpa mengubah kontrak di atas.
