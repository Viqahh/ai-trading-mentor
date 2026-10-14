# D-61 — proposal trial owner pertanyaan bebas (draf, 14 Oktober 2026)

Status: **DISETUJUI owner 14 Okt 2026: opsi A, satu percakapan (46a15798…)**; aktif di Preview 6hj4i0mtt — lihat runbook. Teks di bawah adalah draf asli.

Draf asli: Berlaku hanya setelah UAT `CONFIRM#2` lolos. Angka saldo diperbarui dari ledger aktual setelah UAT. Belum ada kode trial, scope DB atau approval yang dibuat.

## Masalah yang diselesaikan
Approval per unit (`TEXT#1`, `IMAGE#1`, `CONFIRM#2`) memberi satu attempt per alur. Akibatnya pertanyaan bebas owner terus ditolak, dan setiap pertanyaan butuh approval baru. Trial memakai **satu jatah gabungan**: owner bebas memilih pertanyaan teks, gambar `clear.png` atau konfirmasi label sampai batas gabungan habis.

## Batas yang diusulkan (owner memilih A atau B)
| | A — di bawah plafon utama 424 HTTP | B — plafon utama dinaikkan |
|---|---|---|
| HTTP tambahan (COUNT + GENERATE) | 26 (424 − 398 setelah retest) | 60 (plafon utama → 458) |
| Committed USD tambahan | 0.15 | 0.30 |
| Generation maks | 13 | 30 |
| Kira-kira (dari biaya smoke aktual) | ±8 pertanyaan teks, atau 2 gambar + 4 teks | ±15 teks + 5 gambar + 5 konfirmasi |

Biaya committed aktual per alur di smoke:
- TEXT USD0.0015 (2 HTTP);
- IMAGE USD0.0185 (6 HTTP, satu repair);
- CONFIRM yang gagal USD0.0036 (4 HTTP).

Batas worst-case per attempt yang dicek sebelum kirim:
- TEXT USD0.0072;
- IMAGE USD0.094 (Sol 2× pada cap 12000/2000);
- CONFIRM USD0.0072.

Plafon biaya utama USD2.50 tetap tidak terlampaui pada A maupun B.

## Yang tetap sama
- Owner saja, Preview privat, kill switch DB dan env, model/prompt/cap yang sudah lolos (Sol ta3-o2 cap 2000; Luna ta3-p6 / ta2-p6 cap 2400, low, store false, tanpa fallback).
- COUNT resmi sebelum GENERATE, reservasi Postgres atomik sebelum setiap HTTP, model guard, ledger append-only, ekspor dan rekonsiliasi di akhir.
- Gambar hanya `fixtures/ta3/clear.png` (hash canonical diverifikasi server). Gambar pribadi, chart live, signup publik dan production butuh keputusan terpisah.
- Tidak ada eval 46/24 ulang. Human acceptance tetap PENDING sampai owner mengisi rubrik sendiri.

## Perubahan kecil yang dibutuhkan setelah disetujui (offline, dengan test)
1. Scope baru `CLOUD-TRIAL` dengan unit `CLOUD-TRIAL-TEXT#1` / `-IMAGE#1` / `-CONFIRM#1`. Batas HTTP per alur dibaca dari baris DB, seperti batas scope sekarang, bukan konstanta satu attempt.
2. Binding: tetap satu percakapan trial (default), atau beberapa percakapan owner sesuai pilihan owner.
3. UI tetap mengikuti `access()`: sisa jatah ditampilkan dalam kata-kata (tanpa nama unit). Saat habis, alasan ditampilkan tanpa beralih ke mock.

## Keputusan owner yang dibutuhkan
Pilih A atau B (atau angka lain), dan binding satu percakapan atau beberapa.
