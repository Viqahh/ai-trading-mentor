# Review R02 bid/ask dan handoff offline — c303ea8

15 Oktober 2026. Codex, reviewer AI. Ini review kode+gambar dataset dan proposal koreksi anotasi, bukan izin live atau acceptance output privat.

## Kesimpulan

**Perbaiki definisi anotasi bid/ask secara konsisten sebelum lanjut. Belum perlu mengubah runner agar menerima dua jenis label.**

PRICE_TAG dalam prompt observer berarti penanda harga. Kotak bid/ask PENJUALAN/PEMBELIAN memang berisi harga yang terbaca pada screenshot. Mengklasifikasikan harga dalam kotak itu sebagai PRICE_TAG adalah interpretasi yang masuk akal, sedangkan truth memilih OTHER tanpa keputusan eksplisit untuk bentuk UI ini. Jadi temuan ini menunjukkan celah konvensi anotasi, bukan bukti angka itu dibuat-buat.

Reviewer Codex sebelumnya menerima anotasi OTHER tanpa mengunci batas untuk kotak bid/ask. Itu kekurangan review anotasi awal. Jangan menyalahkan owner atau menganggap perbedaan yang sudah diketahui ini sebagai alasan memperluas pengecualian untuk semua OTHER.

## Bukti independen dan batasnya

- Codex membaca source pada `c303ea8`: laporan tahap 2, ImageObservation/labelNumber, instruksi observer, DATA-CONTRACTS dan runner TA3.
- Screenshot final R02/R03/R06/R07/R08 sudah diterima dan diperiksa dalam paket dataset. R02 memiliki kotak bid `4.150,910` dan ask `4.151,440`; teks dan lokasi ini bukan hasil menebak.
- Codex menjalankan **5/5 pemeriksaan offline PASS** memakai fungsi `autoChecks` aktual dari commit tersebut, observation sintetis dan truth dari paket yang diterima: (1) truth OTHER mereproduksi dua mismatch; (2) mengganti hanya dua kotak bid/ask itu menjadi PRICE_TAG menghilangkan mismatch; (3) PRICE_TAG `9999` tetap ditolak; (4) angka OHLC `4.104,405` yang masih OTHER tetap ditolak jika model mengubahnya menjadi PRICE_TAG; (5) sumbu R01 `1.1250` tetap tidak boleh dibaca sebagai PRICE_TAG.
- Ini pengujian comparator, bukan SDK, pipeline penuh atau respons model. Tidak ada API/cloud write. Output unit real terbaru belum diberikan kepada Codex; klaim R01 must PASS, isi jawaban R02, pemakaian516/USD1.0779458 dan cloud=lokal masih berdasarkan laporan Claude.

## Handoff Claude — satu batch offline

Gunakan folder ai-trading-mentor saja. Pertahankan semua receipt/bukti hasil live lama. Tidak ada API/COUNT, deploy, prompt baru, model baru, perubahan validator/tokenizer/schema/region tolerance, atau perluasan runner dalam batch ini.

1. **Kunci konvensi label yang sempit:** angka harga dalam kotak bid/ask PENJUALAN/PEMBELIAN adalah PRICE_TAG, dengan catatan konteks bid/ask; bukan harga close atau harga live terverifikasi. Caption PENJUALAN/PEMBELIAN tetap OTHER, spread dan volume tetap OTHER; angka OHLC tidak otomatis ikut dipromosikan. Aturan yang ada tetap mewajibkan konfirmasi user+citation sebelum angka harga boleh dipakai tutor.
2. Terapkan pada semua lokasi yang memang terlihat, berdasarkan piksel final:
   - R02/R06 dan panel kanan R08: `4.150,910`, `4.151,440`.
   - R03/R07: `55,93800`, `55,96100`.
   - Jangan ubah label lain hanya karena juga berisi angka. Region dan PNG final tetap bila tidak ada alasan independen untuk koreksi.
3. Buat revisi manifest terpisah. Simpan manifest beku dan hash lama sebagai dasar hasil tahap2; jangan menimpa bukti lalu mengubah run lama menjadi PASS. Catat alasan perubahan setelah hasil live secara terbuka sebagai revisi konvensi anotasi. Riwayat R02 tetap HALTED menurut truth lama; penilaian ulang dengan truth baru harus diberi identitas terpisah.
4. Re-score observation R02 yang benar-benar tersimpan terhadap revisi truth secara offline; cek setiap label harga, jenis dan lokasinya serta review tutor final. Jangan hanya mengecek dua nilai dari laporan. Pastikan tidak ada mismatch lain yang tertutup.
5. Tinjau apakah perubahan hanya truth dan **tidak pernah masuk payload provider**, sehingga observer/tutor request R01 tetap kompatibel. Dokumentasikan R01#1 p9 yang sudah selesai sebagai bukti kompatibel bila semua input/config/policy relevan terbukti sama. Manifest hash global ikut identitas: runner existing tidak otomatis me-reuse unit dengan hash baru. Jangan mengubah pencatatan identitas atau membangun subsistem resume. Penggunaan selector hanya unit tersisa harus ditopang indeks kompatibilitas yang jujur; jangan mengklaim semua unit berjalan pada satu hash baru.
6. Bangun ulang paket review revisi dan sediakan paket kecil tambahan dalam evals/private/real-image/: bukti unit R01#1 p9 dan R02#1 (observation, outcome/content final, refs/evidence, calls/usage/diag), manifest revisi, dan catatan re-score/compatibility. Tidak menyertakan key, .env, seluruh repo atau output INVALID yang memang tidak disimpan. Owner dapat mengunggah ZIP ini untuk audit independen; tidak perlu mengirim gambar yang tidak berubah lagi.
7. Checks cukup untuk perubahan data: hash/dimensi/region, gate tanpa network, re-score dengan comparator aktual, tautan paket, dan konsistensi revisi. Tidak perlu bump prompt atau mengulang full suite produk untuk perubahan anotasi/dokumen saja. Catat aktual dan commit hanya laporan/kontrak anotasi yang memang boleh masuk Git; data privat tetap di-ignore.

### Rencana lanjut yang harus dihitung sekaligus, belum dijalankan

Berdasarkan checkpoint laporan 516/598 HTTP, tersisa82 HTTP. Jika kompatibilitas R01#1 dan hasil re-score R02 dibuktikan serta diterima dalam keputusan owner:

- R03–R08#1 = enam unit × max3 GEN = **36 HTTP**.
- R01#2–5 = empat unit × max5 GEN = **40 HTTP**.
- Total **76 HTTP**, sehingga worst cumulative592. Tidak otomatis menambah budget.
- Jika owner memilih retest R02#1, tambahan max6 HTTP membuat total lanjutan **82 HTTP**, worst cumulative598, tepat sisa batas. Itu pilihan retest, bukan wajib membayar ulang hasil yang dapat dinilai offline.
- Kalau R01#1 diputuskan harus diulang karena kompatibilitas tidak terbukti, hitung ulang keseluruhan sebelum live. Jangan mengandalkan resume otomatis dengan hash manifest berubah atau mengklaim tetap muat di82.
- Hitung biaya dengan preflight aktual pada selector yang dipilih; jangan menurunkan allowance COUNT, menghapus repair atau menaikkan batas diam-diam agar muat.

Setelah hasil offline dan paket bukti tersedia, ajukan satu keputusan owner untuk menerima revisi konvensi, bukti kompatibel dan antrean lanjut. Izin sumber/kirim/simpan/retensi sebelumnya tetap, jika scope datanya sama; tidak diminta ulang. Approval live tetap harus terikat hash manifest revisi. Kondisi stop mekanis **dan kualitas** tetap berlaku. Ini tidak mengaktifkan upload arbitrary, app Preview, TA4, TA6 atau Production.

## Batas rekomendasi

Revisi truth setelah live harus transparan, tetapi tidak semua kesalahan anotasi memerlukan kelonggaran kode atau pengulangan semua call. Selesaikan ketidakjelasan jenis pada dataset ini dahulu. Jangan menambahkan allowed_kinds generik, membuat semua OTHER boleh menjadi PRICE_TAG, atau mengubah penilaian lama agar tampak tidak pernah gagal.
