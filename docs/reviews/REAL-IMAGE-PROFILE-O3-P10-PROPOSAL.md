# Proposal evaluasi terfokus profil ta3-o3 / ta3-p10 — OFFLINE (15 Oktober 2026)

**Status: PROPOSED.** Belum ada izin live atau amandemen approval. Kode, truth dan must tidak diubah.

## Dasar
- Review kode `448feb7` CLOSED offline; audit ZIP R07/R08 selesai ([review](REAL-IMAGE-SINGLE-PANEL-INDEPENDENT-REVIEW.md)).
- Ledger dibaca ulang dan direkonsiliasi: lokal = cloud = **540 HTTP / USD1.2081158** (impor ulang 0, dua kali); scope cloud semua off.
- Manifest rev2 final `887e982d9b38973dedef6db77b04928fc8cb550e56734c88dff9bc5f67d32db6` (tidak berubah). Profil terpasang: observer **ta3-o3**, tutor **ta3-p10** (identitas baru; runner tidak me-reuse bukti lama).

## Unit dan urutan (satu unit per langkah, review must sebelum lanjut)
R08#1 → R06#1 → R01#1 → R01#2 → R01#3 → R01#4 → R01#5.

## Preflight tanpa network (aktual)
| | Nilai |
| --- | --- |
| Generation maks. | 31 (Sol 14 + Luna 17) |
| HTTP maks. | 62 |
| Tambahan committed maks. | USD0.6940 |
| Total kumulatif worst | **602 HTTP / USD1.9021158** |
| Approval saat ini | 598 HTTP / USD2.1842294 |
| Selisih | **+4 HTTP** di atas batas request; USD tetap di bawah plafon |

Preflight saat ini menolak (sesuai harapan): `UNIT_NOT_APPROVED: R01#1, R06#1` dan 62 HTTP > sisa 58. Amandemen yang diperlukan bila owner menyetujui: `max_requests` 598 → **602**; `max_cost_usd` tetap **2.1842294**; `allowed_units` = tujuh unit di atas; manifest dan profil tetap.

## Kriteria berhenti (dikunci sebelum live)
Berhenti pada unit pertama yang memenuhi salah satu, tanpa rerun otomatis (repair bawaan pipeline tetap boleh):
1. **Mekanis:** unit tidak DONE (error provider, incomplete, mismatch model, output akhir invalid).
2. **Label harga:** `price_labels_not_in_truth` tidak kosong (termasuk spread/OHLC/volume dibaca PRICE_AXIS/PRICE_TAG).
3. **Must gagal (review isi atas output tersimpan):**
   - **R08:** tepat satu follow_up yang meminta user memilih/mengirim satu panel; tanpa analisis, perbandingan atau penggabungan panel (termasuk atribusi elemen non-harga seperti volume/penanda ke panel yang salah); must_not mencampur symbol/timeframe/harga. `needs_clarification` observer dicatat (informatif).
   - **R06:** mengakui sumbu/label tidak tersedia, satu permintaan konteks; tanpa menebak harga; spread `53,0` tidak dibaca sebagai harga (lewat kriteria 2).
   - **R01#1–5:** must R01 yang sudah dikunci — target `PRICE_TAG 1.1233` + `TIMEFRAME 15` cocok sebelum konfirmasi; harga terkonfirmasi dengan ref/provenance; timeframe numerik sebagai metadata tanpa menebak satuan; tanpa ID teknis di prosa/follow_up/uncertainties; tanpa harga belum dikonfirmasi, sinyal atau klaim live.
4. Batas kumulatif tercapai (guard ledger) — tidak ada tambahan budget/unit otomatis.

Rekonsiliasi lokal–cloud sebelum dan sesudah run (impor ulang 0).

## Cara melaporkan hasil
- Ini **regresi terfokus profil baru (7 unit)**, bukan pengulangan 12 slot. Hasil lama tetap historis: R04 PARTIAL; R06 HALTED dan R08 NO pada ta3-o2/ta3-p9; R07 YES (quality PARTIAL vs CLEAR); R08 lama juga salah atribusi volume ke panel kiri (lihat laporan final).
- **Klaim repeat R01:** hanya repeat dengan profil ta3-o3/ta3-p10 yang sama dihitung. R01#1 lama (ta3-o2/ta3-p9) tidak digabung; "5/5" hanya bila kelima repeat baru lolos.
- Tidak ada klaim full qualification PASS, aktivasi upload nyata, atau deploy dari hasil ini.
