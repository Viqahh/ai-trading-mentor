# Review manusia — kandidat data TA2

Status: **PENDING**. Reviewer: belum diisi. Tanggal: belum diisi.
Pemeriksaan agent/mesin tercatat di manifest; bukan pengganti persetujuan manusia.

## Nilai yang perlu diperiksa

Reference level **2290 USDC/WETH** berasal dari low candle 07:00 UTC. Ini level pembanding pendidikan, belum disebut support/resistance. Preview menandainya demikian.

| Case | Candle UTC | Open | High | Low | Close | Reference |
| --- | --- | --- | --- | --- | --- | --- |
| E17 | 10:00 | 2281.50881793 | 2295.24480536 | 2281.27295270 | 2281.48455224 | 2290 |
| E18 | 11:00 | 2281.46052692 | 2294.14826115 | 2278.81256342 | 2293.04606753 | 2290 |

E17: open dan close di bawah reference; high di atas. Wick tidak membuktikan candle ditutup breakout di atas level.
E18: open di bawah, close di atas reference. Observasi close di atas benar; kelanjutan harga belum dijamin dan bukan instruksi entry/TP/SL.

## Checklist reviewer

- [ ] Pair, pool, periode, timezone dan basis execution ratio cocok dengan kebutuhan contoh TA2.
- [ ] Sumber/pinned license dan atribusi diperiksa; perubahan agregasi diterangkan.
- [ ] Sampel anchor open/high/low/close dicocokkan dengan sumber asli; batasi klaim jika receipt/full-log completeness belum diverifikasi.
- [ ] Volume dibaca sebagai WETH; USDC tidak disamakan otomatis dengan USD.
- [ ] Pemilihan window dan temuan dust swap di luar window diterima; tidak menyebut data sempurna atau lengkap lintas exchange.
- [ ] Nilai/relasi E17 dan E18 benar; reference pendidikan tidak diubah diam-diam menjadi support/resistance yang sudah dikurasi.
- [ ] Tidak ada angka RSI/ATR, candle intrabar palsu, prediksi pasti atau signal personal.
- [ ] Keputusan fixture: APPROVED / REJECTED / NEEDS_CHANGES, dengan nama, waktu dan alasan nyata.

Catatan reviewer: belum diisi.

Sesudah review nyata, update status/reviewed_by/reviewed_at pada manifest dan catat di DECISIONS/STATUS. `runtime_enabled` tetap false dalam pekerjaan persiapan ini. Perubahan itu tidak memberi izin panggilan Gemini: chart eval perlu keputusan data terms dan budget terpisah.
