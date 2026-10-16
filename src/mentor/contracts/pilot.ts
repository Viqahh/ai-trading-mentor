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
