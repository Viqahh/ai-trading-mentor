# Kandidat fixture TA2 — WETH/USDC, Uniswap V2, 12 Mei 2026

**DRAFT_MACHINE_VALIDATED · HUMAN_REVIEW PENDING · runtime_enabled=false.**
Data sudah ada dan perhitungan bisa direproduksi. Fixture belum boleh masuk katalog runtime, disebut reviewed/curated, atau dikirim ke Gemini berdasarkan approval TA1 sintetis.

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
```

Verifier memakai standard library, tanpa network, key, dependencies aplikasi baru atau database. Ia mereproduksi candles.json dari CSV, memeriksa hash/order/gap/flow/anchor serta expected facts E17/E18. Manifest mencatat hash partisi asli dan hasil ekstraksi. Original Parquet bisa diambil dari URL pinned dalam manifest; tidak perlu mengunduh ulang untuk pemeriksaan offline.

## Temuan kualitas dan batas bukti

Full day punya dust swap pada 22:56:59 UTC: raw USDC output 1 unit (=0,000001 USDC), WETH input 585565939 wei; rasio sekitar 1707,75 USDC/WETH terkena pembulatan integer. Window ini dipilih sebelum event itu. **Tidak ada event dalam window yang dibuang karena harganya.** Jangan memperpanjang window tanpa review kualitas baru.

Hash dan occupied hours bukan bukti bahwa publisher menangkap seluruh log blockchain. Cross-check receipt independen belum berhasil: public RPC menolak akses dan block explorer tidak tersedia di lingkungan audit. Statusnya **NOT_VERIFIED**, bukan PASS. Review manusia masih wajib; checklist dan nilai pembanding ada di [REVIEW.md](REVIEW.md), preview di [review.svg](review.svg). Tidak ada indikator tambahan atau klaim support/resistance otomatis.

Ini persiapan data D-41. Belum ada chart/runtime snapshot TA2, keputusan izin/budget eval chart, atau perubahan primary/fallback/prompt/budget TA1.
