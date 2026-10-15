# Dataset chart nyata (REAL_IMAGE_V1)
Status: **ASSETS_MISSING · NOT_REVIEWED · NOT_APPROVED.** Spec dan call plan: [docs/phases/REAL-IMAGE-PREP.md](../../docs/phases/REAL-IMAGE-PREP.md).

- `manifest.json` adalah rancangan (format `real-image-manifest-proposal-v1`): 4 capture asli (R01–R04) + 4 turunan terdokumentasi (R05–R08). File, hash, izin, review dan truth masih kosong; jangan diisi dengan nilai fiktif.
- `source/` = salinan lampiran owner (saat ini **salinan chat**, bukan file asli); `R01.png`–`R08.png` = PNG final (`processImage`) dan turunan; `manifest.draft.json` = draft anotasi NOT_REVIEWED. Skrip pembuatnya di `.scratch/real-prep.mts` dan `.scratch/real-annotate.mts` (tidak di-commit).
- Gambar di folder ini **tidak di-commit** (`.gitignore`) sampai owner mengizinkan penyimpanan Git; output eval masuk `evals/private/real-image/` (juga diabaikan Git).
- Runner: `EVAL_SET=real npm run eval:ta3` (dry-run) / `EVAL_SET=real npm run eval:ta3:preflight`. Live ditolak sampai gate dataset dan approval `REAL_IMAGE_EVAL` lengkap.

## Langkah setelah owner mengirim empat screenshot
1. Validasi format, ukuran (≤ 4 MiB final) dan sanitasi informasi akun; catat hash sumber.
2. Re-encode dengan `processImage` (sama dengan app); catat hash/dimensi PNG final, tanpa resize diam-diam.
3. Buat turunan R05–R08 secara deterministik (blur/crop/overlay/composite) dengan transform + parent hash; original tidak diubah.
4. Draft label bertipe (PRICE_AXIS, PRICE_TAG, SYMBOL, TIMEFRAME, TIME_AXIS, OTHER) + region dari piksel final; manusia memeriksa truth dan izin sebelum REVIEWED. `null` = belum dianotasi; `[]` hanya setelah review menyatakan tidak ada label terbaca. Tiap label wajib `kind`, `text`, `region_normalized` {x,y,w,h ∈ [0,1]}; quality salah satu CLEAR/PARTIAL/UNREADABLE/NOT_A_CHART. R01 wajib `required_confirmation_targets` {price: {kind: PRICE_TAG|PRICE_AXIS, text}, timeframe: {kind: TIMEFRAME, text}} yang menunjuk tepat satu label. REVIEWED wajib `reviewer` + `reviewed_at`; izin wajib owner, tanggal, lokasi dan retensi. **Konvensi bid/ask (rev2):** angka harga di dalam kotak bid/ask (PENJUALAN/PEMBELIAN) = PRICE_TAG (konteks bid/ask; bukan close/live); caption, spread, volume dan OHLC tetap OTHER.
5. Setelah dataset REVIEWED dan dibekukan: hitung ulang biaya dari ledger aktual dan ajukan **satu** approval live untuk seluruh antrean (kualifikasi R01#1 → sweep R02–R08 → repeat R01#2–5).

# Empat screenshot yang dibutuhkan

Ambil sendiri dari chart yang boleh Anda gunakan dan kirim untuk evaluasi. Kirim file asli PNG/JPEG, bukan foto monitor. Jangan upload ke app pilot yang sudah ditutup.

1. **Desktop tema gelap:** satu panel candlestick, symbol, timeframe, sumbu harga, dan tag harga terakhir terlihat jelas.
2. **Desktop tema terang:** satu panel chart lain dengan instrument atau timeframe berbeda. Sumbu harga dan waktu terlihat.
3. **Mobile:** satu panel candlestick, label masih bisa dibaca. Jangan sengaja mengecilkan teks.
4. **Chart historis:** satu panel chart lama; tanggal market terlihat pada chart. Waktu screenshot bukan pengganti tanggal market.

Minimal tiga chart berbeda, mencakup dua instrument dan dua timeframe. Tidak wajib XAUUSD atau angka tertentu.

Sembunyikan nama akun, email, saldo, nomor akun, posisi dan order sebelum mengambil screenshot. Jangan menutup label chart yang mau diuji. Simpan resolusi asli; batas file final mengikuti upload app (maksimal 4 MiB di Vercel).

Sertakan:
- sumber aplikasi chart dan siapa yang mengambil gambar;
- izin mengirim gambar ke OpenAI untuk evaluasi;
- izin menyimpan gambar dan output di repo privat, atau lokasi privat lain yang disepakati;
- koreksi Anda atas label yang benar-benar terlihat setelah Claude membuat draft anotasi.

Jika izin salah satu gambar tidak jelas, gambar itu belum boleh dipakai live. Screenshot mock clear.png dan gambar sintetis lama tidak menggantikan empat screenshot ini. Claude akan membuat blur/crop/overlay/composite sebagai turunan yang diberi label jelas.
