# Kandidat fixture TA2 — WETH/USDC, Uniswap V2, 12 Mei 2026

**REVIEWED_FOR_DEVELOPMENT · APPROVED_BY_CODEX_AGENT · runtime_enabled=false (runtime belum dibuat).**
Review agent D-42 selesai: [AGENT-REVIEW.md](AGENT-REVIEW.md); perhitungan dan verifier diperiksa ulang serta diperbaiki. Data sudah ada dan perhitungan bisa direproduksi. D-43 menerima review eksternal Codex untuk fixture pengembangan TA2. Fixture boleh dipakai sebagai baseline katalog lokal ketika TA2 diimplementasikan; sebut reviewed oleh agent, bukan curated oleh manusia. Approval TA1 sintetis tidak mengizinkan pengiriman chart ke Gemini.

## Isi dan sumber

- 16 candle **1 jam**, 00:00 sampai 15:00 UTC; window `[2026-05-12T00:00:00Z, 2026-05-12T16:00:00Z)`.
- 502 swap dari satu pool Uniswap V2 Ethereum `0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc`.
- Sumber: [Chainticks DEX Swaps](https://huggingface.co/datasets/Chainticks/dex-swaps), revision `13acfacfa1646555da3a492ed625fcae2f77d39f`, partisi 12 Mei berisi 4.719 event. Pool V3 dan event di luar window tidak dipakai.
- Publisher menyatakan hanya event on-chain, bukan penjualan ulang venue REST. [License pinned](https://huggingface.co/datasets/Chainticks/dex-swaps/blob/13acfacfa1646555da3a492ed625fcae2f77d39f/LICENSE): **CC BY 4.0**. Simpan atribusi + link sumber/lisensi + keterangan perubahan dari manifest ketika data ditampilkan/didistribusikan. Tidak mengklaim afiliasi atau endorsement.
- Data ini **WETH/USDC**, bukan BTCUSDT/Binance atau ETH/USD. Jangan menyalin label pair dari mockup. Pair contoh tidak mengubah produk menjadi feed atau engine trading.

## Perhitungan

`source-swaps.csv` mempertahankan indeks baris pada partisi asli, waktu/identitas event dan empat integer amount dari event Swap. Symbol/decimals/address dicocokkan dengan raw metadata sebelum ekstraksi. Sender/recipient tidak disalin ke fixture.

USDC = `abs(amount0In - amount0Out) / 10^6`; WETH = `abs(amount1In - amount1Out) / 10^18`. Harga = USDC / WETH. Ini **effective execution ratio**, mengandung fee/pembulatan dan bukan mid/spot price pool. Volume = total absolute WETH per jam, bukan quote volume USDC. Hanya swap satu input/satu output lintas token diterima.

Urutan `(block_number, log_index)`; OHLC = harga pertama/tertinggi/terendah/terakhir dalam bucket UTC. Decimal dibulatkan HALF_EVEN ke 8 tempat. Tidak ada interpolasi atau candle forward-fill. `closed=true` karena akhir setiap bucket tidak melewati cutoff tetap 16:00 UTC; tidak memakai jam sistem. Market time saat adapter dibuat = open time candle terakhir, 15:00 UTC. `captured_at`/UUID snapshot baru dibentuk backend kelak, tidak dipalsukan di fixture.

```bash
python3 fixtures/ta2/weth-usdc-uniswap-v2-20260512/verify.py
python3 fixtures/ta2/weth-usdc-uniswap-v2-20260512/review_checks.py
```

Verifier memakai standard library, tanpa network, key, dependencies aplikasi baru atau database. Ia mereproduksi candles.json dari CSV, memeriksa hash/order/gap/flow/anchor serta expected facts E17/E18. Checks tetap aktif dengan Python -O. Manifest identity/token decimals/window/cutoff dan hash+ukuran data/license diperiksa. Regression tests memeriksa perhitungan rasional independen dan 17 skenario korupsi. Manifest mencatat hash partisi asli dan hasil ekstraksi. Original Parquet bisa diambil dari URL pinned dalam manifest; tidak perlu mengunduh ulang untuk pemeriksaan offline.

## Temuan kualitas dan batas bukti

Full day punya dust swap pada 22:56:59 UTC: raw USDC output 1 unit (=0,000001 USDC), WETH input 585565939 wei; rasio sekitar 1707,75 USDC/WETH terkena pembulatan integer. Window ini dipilih sebelum event itu. **Tidak ada event dalam window yang dibuang karena harganya.** Jangan memperpanjang window tanpa review kualitas baru.

Review D-42 menemukan dua swap quote <0,01 USDC di dalam window, termasuk event 07:03:11 yang membentuk low 2290. Semua tetap ada. Reference contoh telah diganti ke open 08:00 **2292.45439017**, dari swap 7360.845450 USDC / 3.210901591573819129 WETH. Candles tidak difilter. Fee/slippage dari dua arah swap dapat membentuk wick; contoh ini untuk membaca nilai candle, bukan mengklaim breakout spot atau level market terkurasi.

Hash dan occupied hours bukan bukti bahwa publisher menangkap seluruh log blockchain. Cross-check receipt independen belum berhasil: public RPC menolak akses dan block explorer tidak tersedia di lingkungan audit. Statusnya **NOT_VERIFIED**, bukan PASS. Review eksternal agent diterima owner untuk pengembangan; keputusan dan nilai pembanding ada di [REVIEW.md](REVIEW.md), preview di [review.svg](review.svg). Tidak ada indikator tambahan atau klaim support/resistance otomatis.

Data disiapkan D-41, diaudit/dikoreksi D-42, dan disetujui untuk pengembangan lewat review eksternal agent D-43. Belum ada chart/runtime snapshot TA2, keputusan izin/budget eval chart, atau perubahan primary/fallback/prompt/budget TA1.


## D-44 — Aktivasi runtime lokal
7 Oktober 2026: runtime_enabled=true, runtime_scope=LOCAL_DEVELOPMENT_ONLY. Kalimat runtime false di catatan D-43 di atas adalah kondisi historis sebelum kode TA2 dibuat. Candle/CSV/hash source, reference serta reviewer/scope D-43 tidak diubah. Production dan provider chart nyata diblokir. Ini bukan approval manusia/pilot/data terms Gemini.
