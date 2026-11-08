// TA5 pilot terms shown before the first live use; docs/pilot/TA5-PILOT-GUIDE.md carries the same text (unit test).
export const PILOT_TERMS = [
  "Ini pilot privat untuk belajar trading. Jawaban bukan saran investasi dan bukan sinyal jual/beli.",
  "Pertanyaanmu dan gambar uji dikirim ke OpenAI untuk diproses. App meminta agar tidak disimpan (store=false), tetapi kebijakan data provider tetap berlaku. Jangan menulis data pribadi, akun atau trade nyata.",
  "Hanya gambar uji clear.png yang dianalisis; gambar lain tidak dikirim.",
  "Draft gambar dihapus setelah 24 jam, gambar terkirim setelah 30 hari; percakapan disimpan sampai dihapus. Materi pembelajaran masih draft, belum disetujui reviewer.",
  "Jatah per tester terbatas. Percakapan dan pemakaianmu dapat ditinjau owner untuk evaluasi pilot.",
];
// D-67 owner app trial terms (the trial scope only; the pilot terms above stay as accepted by the pilot testers).
export const TRIAL_TERMS = [
  "Ini uji privat owner untuk belajar trading. Jawaban bukan saran investasi dan bukan sinyal jual/beli.",
  "Pertanyaanmu dan gambar yang disetujui dikirim ke OpenAI untuk diproses. App meminta agar tidak disimpan (store=false), tetapi kebijakan data provider tetap berlaku.",
  "Hanya clear.png dan gambar dataset yang disetujui (dicocokkan dari isi gambar di server) yang dianalisis; gambar lain tidak dikirim.",
  "Gambar dataset dijelaskan secara kualitatif: angka di gambar hanya pembacaan dan tidak bisa dikonfirmasi sebagai harga; symbol/timeframe bisa dikonfirmasi.",
  "Gambar disimpan di database Preview: draft kedaluwarsa setelah 24 jam, gambar terkirim setelah 30 hari, lalu dibersihkan job berkala (tiap jam). Teks percakapan disimpan sampai dihapus; cadangan database mengikuti Supabase.",
  "Jatah uji terbatas; gagal dan perbaikan otomatis ikut mengurangi jatah. App tidak beralih ke jawaban tiruan.",
];

// D-75: Production consent is independent of historical Preview/pilot consents.
export const PRODUCTION_TERMS = [
  "Ini mentor pembelajaran trading. Jawaban bisa salah; bukan saran investasi atau sinyal jual/beli.",
  "Pertanyaan, konteks chart historis, dan gambar yang kamu kirim diproses oleh OpenAI. App memakai store=false; kebijakan retensi provider tetap berlaku.",
  "Unggah satu panel chart yang kamu berhak gunakan. Jangan kirim password, identitas pribadi, atau rincian akun trading. Gambar baru dikirim ke AI setelah Kirim.",
  "Gambar nyata dijelaskan secara kualitatif. Angka pada gambar tidak dapat dikonfirmasi sebagai harga; symbol dan timeframe dapat dikonfirmasi. Chart historis tetap diberi sumber dan waktu; bukan harga live.",
  "Penyimpanan memakai database Production terpisah: draft gambar 24 jam, gambar terkirim 30 hari dengan pembersihan tiap jam. Percakapan disimpan sampai dihapus; cadangan mengikuti penyedia database.",
  "Batas biaya (USD), request dan panggilan model dipakai bersama oleh owner dan supervisor, lintas percakapan, termasuk pemakaian sebelumnya. AI berhenti saat salah satu batas atau masa aktif habis, meskipun saldo provider masih ada. Gagal dan perbaikan otomatis ikut dihitung; tidak ada perpanjangan otomatis atau jawaban tiruan.",
];

/** D-97 invited beta: the same first four points as Production; limits per account, a shared monthly ceiling, no expiry. */
export const BETA_TERMS = [
  ...PRODUCTION_TERMS.slice(0, 4),
  "Penyimpanan memakai database Production: draft gambar 24 jam, gambar terkirim 30 hari dengan pembersihan tiap jam. Percakapan disimpan sampai dihapus; cadangan mengikuti penyedia database.",
  "Setiap akun undangan punya jatah harian dan bulanan sendiri untuk pertanyaan, analisis gambar, dan pencarian berita baru, serta batas biaya per akun. Ada juga satu batas biaya bulanan untuk semua akun (OpenAI dan Brave). AI berhenti saat salah satu batas habis atau beta dimatikan; menghapus percakapan tidak mengembalikan jatah.",
];
