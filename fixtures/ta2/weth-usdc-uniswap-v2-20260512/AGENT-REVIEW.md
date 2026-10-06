> **D-43 — keputusan final pengembangan:** owner menerima review eksternal Codex. Verdict D-42 di bawah dinaikkan menjadi APPROVED_FOR_DEVELOPMENT setelah perbaikan pada commit 8c4c49c. Reviewer tetap Codex (agent); review manusia bukan blocker fixture lokal. Scope: pembacaan candle/evidence dan engineering tests TA2, bukan pilot/kualitas AI atau izin API. Manifest/REVIEW.md mencatat waktu dan scope aktual. Bagian D-42 berikut adalah riwayat audit; PENDING/permintaan human review di sana superseded untuk development saja.

# Review agent fixture TA2 — D-42

**Verdict: sesuai untuk pengembangan terbatas setelah koreksi di bawah; belum approved untuk katalog runtime/pilot.**
Pelaksana: Codex (agent), 6 Oktober 2026. Basis review: commit `26d3ff0a49336c1471c28f0098ff88b1093b9c31` (D-41). Ini review agent, bukan review manusia. `human_review=PENDING`, identitas/tanggal manusia null, `runtime_enabled=false`.

## Bukti sumber dan hitung ulang independen

Original Parquet pinned revision `13acfacfa1646555da3a492ed625fcae2f77d39f` dibaca ulang dengan PyArrow di lingkungan analisis, bukan dependency aplikasi. Hash partisi `26b3bb298f9ea42b763c2309edd314bf1223e062232b574f51997fee2b0626ca`, ukuran 789134 bytes, 4719 event. Semua 502 event V2/pool/window dipilih ulang dari partisi dan dicocokkan terhadap CSV: source row, waktu, block/log/transaction, integer flows, chain/protocol/source kind serta token address/symbol/decimals. Tidak ada event window yang dihapus atau V3 yang ikut masuk.

Perhitungan ulang memakai `fractions.Fraction` dari integer asli dan rounding HALF_EVEN rasional, tidak memanggil fungsi normalizer `derive`. Seluruh **80 nilai OHLC+volume** dan **64 anchor** cocok. Timestamp berarti open time bucket UTC; closed berdasarkan cutoff tetap 16:00, bukan jam sistem. Hash CSV dan candles.json tetap sama dengan D-41.

| Ukuran | Hasil |
| --- | --- |
| Events per jam 00–15 UTC | 21, 62, 21, 39, 24, 23, 27, 34, 22, 28, 29, 29, 19, 54, 29, 41 |
| Arah swap | 290 WETH→USDC; 212 USDC→WETH |
| Rentang execution ratio | 2256.36373777–2345.97404299 USDC/WETH |
| Quote leg terkecil | 0.000229 USDC pada 07:03:11 UTC |
| Event quote leg <0.01 USDC | 2, keduanya tetap disimpan |
| Gap event terbesar yang teramati | 1056 detik, 08:49:47–09:07:23 UTC |
| Chain log completeness / receipt independen | NOT_VERIFIED; bukan disimpulkan dari occupied hours |

## Temuan dan tindakan

1. **Level contoh sensitif terhadap dust rounding — diperbaiki.** Reference 2290 sebelumnya berasal dari low 07:00, event source_row 3542, log 784/block 25077416: 229 raw USDC unit dibayar untuk 100000000000 wei WETH. Itu hanya 0.000229 USDC / 0.0000001 WETH; perubahan satu raw unit USDC saja menggeser rasio 10 USDC/WETH. Angkanya sah sebagai execution ratio, tetapi buruk sebagai anchor contoh yang terlihat seperti level market kuat. Reference diganti ke **open 08:00 = 2292.45439017**, source_row 3571, block 25077700/log 137, transaction `0xd31bda60d5069b4b3c8149d4a2369cfbcd7bdda9643f8413475a08e64ccb7367`. Swap tersebut 7360.845450 USDC / 3.210901591573819129 WETH. ID `reference-08-open`, field `open`. Data candle dan seluruh event tetap utuh. Level ini tetap pembanding pendidikan, bukan support/resistance approved.
2. **Verifier dapat PASS tanpa validasi pada Python -O — diperbaiki.** D-41 memakai assert; Python -O menghapusnya. Duplicate event benar-benar menghasilkan exit 0/PASS pada kode lama. Sekarang checks memakai ValueError eksplisit, termasuk identity/order/gap/flow/hash/facts; tetap aktif dalam optimized mode.
3. **Manifest dan license copy tidak sepenuhnya diperiksa — diperbaiki.** Mengubah decimals USDC menjadi 18, cutoff menjadi 15:30 atau isi SOURCE-LICENSE.txt menghasilkan PASS pada kode lama. Sekarang pinned identity/token units/window/cutoff, basis harga/volume/order/fill, hash+ukuran ketiga file data/license, serta anchor reference diperiksa. Verifier ini satu fixture, bukan validator generic atau bukti autentikasi untuk manifest arbitrary.
4. **Execution ratio bukan market spot candle — batas penggunaan dipertegas.** Uniswap V2 Swap memuat empat amount; kontrak menerapkan fee pada input. Kedua arah swap menghasilkan rasio harga efektif yang berbeda, ditambah slippage dan pembulatan. Karena itu wick/high-low dapat merefleksikan efek tersebut. Chart ini dapat menguji pembacaan nilai candle/ref dan bukti snapshot, tetapi tidak membuktikan breakout pasar, buying pressure, atau support/resistance. Jangan mengganti label menjadi ETH/USD, Binance/BTCUSDT atau pool spot.

## Expected facts sesudah koreksi

| Case | Candle UTC | Open | High | Low | Close | Reference |
| --- | --- | --- | --- | --- | --- | --- |
| E17 | 10:00 | 2281.50881793 | 2295.24480536 | 2281.27295270 | 2281.48455224 | 2292.45439017 |
| E18 | 11:00 | 2281.46052692 | 2294.14826115 | 2278.81256342 | 2293.04606753 | 2292.45439017 |

E17: open/close di bawah reference dan high di atas; wick tidak membuktikan close di atas. E18: open di bawah, close di atas; ini hubungan nilai pada fixture, bukan prediksi kelanjutan atau rekomendasi entry/TP/SL. Reference baru berasal dari candle sebelum kedua kasus. Tidak ada RSI/ATR atau candle intrabar buatan.

## Checks yang dijalankan

- `python3 .../verify.py`: PASS.
- `python3 -O .../verify.py`: PASS untuk file yang benar.
- `python3 .../review_checks.py`: PASS, 3 test methods: 80 pembandingan rasional, reference nondust + pending-review invariants, dan 17 skenario korupsi ditolak (6 raw + 11 file/manifest).
- `python3 -O .../review_checks.py`: PASS; 11 kasus file/manifest juga menjalankan verifier subprocess dengan -O, termasuk duplicate yang hash/byte count-nya diperbarui untuk memastikan penolakan berasal dari validasi event.
- Preview SVG diselaraskan ke reference baru dan diperiksa secara visual; bukan screenshot runtime/chart TA2.
- Tidak mengulang app lint/build/DB/e2e: tidak ada aplikasi/DB/npm dependency yang berubah. Tidak ada call Gemini atau perubahan ledger/approval.

## Research primer dan batas kelulusan

- [Chainticks dataset](https://huggingface.co/datasets/Chainticks/dex-swaps), [pinned LICENSE](https://huggingface.co/datasets/Chainticks/dex-swaps/blob/13acfacfa1646555da3a492ed625fcae2f77d39f/LICENSE): published CC BY 4.0/on-chain records. License copy/hash cocok; atribusi, link dan keterangan agregasi tersedia. Ini bukan jaminan seluruh hak pihak lain atau chain completeness.
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): share/adapt termasuk komersial dengan credit, license link, perubahan dan tanpa endorsement; tetap mempertahankan notices.
- [Uniswap V2 Swap interface](https://github.com/Uniswap/v2-core/blob/master/contracts/interfaces/IUniswapV2Pair.sol) dan [swap implementation](https://github.com/Uniswap/v2-core/blob/master/contracts/UniswapV2Pair.sol): four flows dan fee; mendukung basis execution ratio, bukan verifikasi independen receipt pool ini.
- [Python -O](https://docs.python.org/3/using/cmdline.html#cmdoption-O): menghapus assert; sebab regression di atas.

Review manusia berikutnya fokus pada kesesuaian contoh dan batas execution-ratio chart, memakai REVIEW.md dan preview terbaru. Jangan mengisi human-review dengan nama agent atau mencentang checklist atas nama owner. Sesudah keputusan manusia nyata, fixture dapat dipertimbangkan untuk runtime sesuai TA2; persetujuan input/budget chart tetap terpisah. Review ini tidak mengaktifkan fixture, menutup Gate B TA1, atau memulai runtime TA2.
