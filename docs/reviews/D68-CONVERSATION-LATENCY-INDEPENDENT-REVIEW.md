# D-68 — Review independen Codex

Commit: `c23903ce3da8e06146a9a7e8d26c7d820067a82f`
Tanggal: 16 Oktober 2026
Verdict: **NEEDS SMALL OFFLINE CORRECTION** — dua temuan P2. Belum merekomendasikan deploy atau validasi berbayar otomatis.

## Apa yang benar-benar diperiksa

Saya membaca source prompt/compile, pipeline gambar, adapter OpenAI, UI progres, pembacaan conversation, perubahan runner, test baru, dan laporan D-68. Saya menjalankan enam pemeriksaan terarah menggunakan source core yang disalin dari commit tersebut, provider tiruan, dan tanpa HTTP/OpenAI/embedding. Empat memeriksa wiring/invarian; dua mereproduksi masalah di bawah. Keenam pemeriksaan berhasil, yang berarti kedua bug dapat direproduksi, **bukan bahwa bug sudah diperbaiki**.

Saya tidak menjalankan ulang suite penuh, build, DB, atau browser/cloud Mac. Angka 455 unit, 85 DB, 42 E2E plus satu E2E terpisah berasal dari laporan Claude. Enam turn/16 call privat dan hitungan regresi latency historis belum saya audit dari bukti mentah; penjelasannya masih berdasarkan laporan Claude. Tidak ada paid call, deploy, perubahan repo remote, atau state cloud dalam review ini.

## F1 — P2: progres memakai observation lama sebagai cache yang masih berlaku

Lokasi: `src/mentor/ui/MentorApp.tsx`, blok progres sebelum POST.

UI memakai jumlah seluruh observation pada snapshot. Jika ada satu saja, UI langsung menulis “Menyusun jawaban…” dan tidak memulai polling pembacaan. Namun core hanya memakai observation yang cocok dengan konfigurasi cache aktif: versi observer, schema, provider/model. GET conversation mengembalikan observation lintas versi.

Reproducer: conversation memiliki observation ta3-o3. Predicate UI menganggapnya sudah dibaca. Dengan konfigurasi ta3-o4, pipeline sebenarnya tidak memakai observation lama itu dan memanggil observer, kemudian tutor. Jadi setelah deploy D-68, gambar trial yang pernah dibaca dapat memperlihatkan tahap yang salah selama pembacaan ulang.

Perbaikan minimum: tentukan progres dari pembacaan yang kompatibel dengan cache aktif/turn aktif, atau gunakan status netral sampai tahap diketahui. Pakai kembali kontrak kompatibilitas yang ada; jangan membuat sistem status paralel yang spekulatif.

Regression yang dibutuhkan: observation versi/schema/model lama tidak dianggap cache aktif; observation kompatibel langsung ke tahap tutor; observation baru yang kompatibel memicu transisi tahap. Jangan hanya menguji array kosong versus tidak kosong.

## F2 — P2: semua INCOMPLETE diklaim akibat cap token

Lokasi: `src/mentor/image-turn.ts`, pemetaan error observer; `src/mentor/contracts/errors.ts`.

Adapter mengklasifikasikan respons berstatus incomplete sebagai INCOMPLETE dan mempertahankan alasan provider dalam error. Cabang baru memetakan seluruh kelas itu ke pesan “terpotong karena terlalu banyak teks”. Kelas tersebut tidak mengunci penyebab ke max_output_tokens.

Reproducer sintetis: observer melempar INCOMPLETE dengan alasan content_filter. Pipeline mengembalikan pesan terlalu banyak teks dan menyarankan crop, meskipun alasan sintetisnya bukan cap. Ini bukan klaim bahwa content_filter terjadi dalam trial owner.

Perbaikan minimum: pesan cap hanya untuk alasan cap yang diketahui, atau pakai pesan netral yang akurat untuk INCOMPLETE secara umum. Jangan menebak penyebab. Pertahankan fail-closed, tidak memanggil tutor, retry policy lama, dan larangan menyimpan output invalid nyata.

Regression: max_output_tokens mendapat pesan tepat; alasan lain/tidak tersedia tidak disebut terlalu banyak teks; keduanya berhenti sebelum tutor.

## Penilaian perubahan lain

- Pemangkasan label sumbu merupakan perubahan yang masuk akal terhadap output observer yang panjang. Model/schema/cap tidak berubah dan aturan injeksi serta batas kualitatif tetap terpasang. Ini **instruksi prompt**, bukan batas jumlah yang ditegakkan server. Belum membuktikan model selalu patuh, tidak pernah terpotong, atau lebih cepat.
- Prompt bahasa sehari-hari/kompleks dan jawaban proporsional sudah terhubung ke compile. Mock membuktikan wiring, bukan kualitas bahasa. Ini perubahan prompt, bukan training/fine-tuning model.
- cached_input_tokens menambah telemetri. Ini bukan implementasi cache baru atau bukti hit rate, latency, maupun penghematan nyata.
- Estimasi pengurangan 600–750 token/4–5 detik harus tetap disebut estimasi. Waktu hingga jawaban tampil di browser belum diukur.
- Prototipe 20 pasangan memakai kemiripan kata/Jaccard. Hasilnya menunjukkan threshold **prototipe leksikal** tidak aman; tidak membuktikan embedding semantic cache tidak layak. Penundaan semantic cache tetap masuk akal karena konteks percakapan, isolasi data, belum ada bank jawaban terkurasi, dan volume rendah. Angka tambahan latency embedding yang belum diukur harus ditandai asumsi.
- Jangan melonggarkan validator, mematikan COUNT, menaikkan cap/model, atau membuat fallback untuk mempercepat respons dalam batch koreksi ini.

## Rencana live: hitungannya benar, keputusan belum ada

Proposal 24 ASK teks + Q01 + Q07 mempunyai batas 56 generation/112 HTTP dan USD0.3680 menurut harga/cap/allowance proyek. Jadi aritmetikanya cocok, tetapi itu belum otomatis disetujui sebagai “validasi kecil” dan tidak boleh mengambil jatah trial owner.

Alternatif awal yang lebih terfokus: delapan holdout + C09/C11/C14/C15 dev, ditambah Q01 dan Q07. Dengan kontrak call plan yang sama, batasnya 32 generation/64 HTTP/USD0.2816. Ini **usulan**, bukan approval, dan bukan bukti mutu umum. Tetapkan pilihan serta kriteria sebelum live, dari ledger aktual setelah penutupan trial; jangan memakai checkpoint lama 574 seolah masih aktual.

Tidak perlu rerun berbayar untuk membuktikan F1/F2. Simpan holdout terpisah dan jangan menyisipkan jawabannya ke prompt. Jangan deploy prompt baru ke trial yang masih berjalan.

## Satu batch lanjutan untuk Claude

1. Identifikasi satu running task tersisa. Selesaikan bila test/build; bila server dev sengaja berjalan, laporkan dan jangan menghentikan proses tanpa verifikasi identitas/PID/cwd.
2. Perbaiki F1/F2 offline, tambahkan regression yang membedakan kasus sebenarnya, lalu jalankan checks relevan sekali pada source final. Pertahankan model, cap, guard, kebijakan, dan versi prompt yang sudah ada kecuali ada alasan perubahan isi yang nyata.
3. Koreksi batas klaim latency/cache dalam laporan. Sertakan SHA source final, hasil test, dan batas bukti.
4. Siapkan satu ZIP bukti diagnosis dari enam turn/16 call yang sudah dibaca, beserta receipt/diagnostik relevan dan SOURCES+sha256, untuk audit independen. Pilih field minimum; tanpa key, env, gambar, atau output invalid. Jangan memanggil provider lagi untuk membuat bukti. Simpan seluruhnya di dalam folder ai-trading-mentor dan abaikan data privat dari Git.
5. Dalam batch yang sama, susun **planning TA6 M1 keamanan dan beban**, bukan implementasi paralel:
   - inventaris perlindungan aktual versus gap;
   - matriks rate limit per jalur: auth, upload, generation/retry, dan pembacaan/polling; akun/IP tepercaya/global sesuai fungsi jalur, bukan satu angka untuk semua;
   - batas concurrency lintas percakapan, timeout/backpressure, idempotensi, dan budget atomik;
   - ownership conversation/attachment/observation/retry/delete; uji negatif dua akun;
   - secret/service role, RLS dan grant, error/log yang tidak membocorkan data;
   - isolasi cache antaruser/versi/riwayat, retensi dan invalidasi bila cache kelak dibuat;
   - rencana load test provider tiruan dengan p50/p95, overload, dan bukti penolakan tidak memanggil AI;
   - release gate sebelum signup/publish publik. SSO Preview tidak menggantikan authorization aplikasi.
   Pilih mekanisme sederhana yang sesuai stack; jangan menambah layanan berbayar atau semantic cache sekarang.
6. Ajukan **satu paket keputusan live** sesudah koreksi dan status trial/ledger jelas: unit, worst-case, plafon kumulatif, stop criteria, dan perubahan deployment. Jangan menyalakan API, embedding, deploy, signup publik, scope, atau approval dalam batch offline ini.

TA6 implementasi menunggu batch D-68 tuntas dan rancangan M1 yang konkret. Planning M1 boleh digabung sekarang; dua prompt implementasi yang berjalan bersamaan akan menyulitkan penilaian source dan hasil.
