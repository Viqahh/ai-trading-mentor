# D-80 — Review kualitas Guide berdasarkan tingkat materi
Status: rancangan acceptance; belum hasil model nyata. Unit/schema/prompt/UI checks tidak menilai kualitas pendidikan. Tidak ada kewajiban mencoba semua kasus berbayar pada sisa smoke.
## Rubrik 0–2 per dimensi
Konteks pertanyaan mandiri; prasyarat sudah dijelaskan; beban satu konsep; sesuai level dan Custom Rules; respons terhadap bingung/salah menjaga tujuan dan langkah. Setiap dimensi minimal1, total minimal8/10; gagal bila mengarang bukti chart, memberi signal pribadi, atau mengklaim penguasaan tanpa bukti.
## Kasus review (bukan template jawaban)
| Kasus | Pengaturan dan jalur | Yang harus terlihat |
| --- | --- | --- |
| Pemula struktur pasar | Beginner, ringkas, teks; minta belajar dari nol | Definisi puncak/lembah yang mudah, satu contoh hipotetis, satu pertanyaan dengan objek dan pembanding jelas; bukan langsung perubahan tren gabungan |
| Bantuan langkah | Beginner, Guide aktif; "aku masih bingung" | HELP_WITH_PENDING tanpa assessment, contoh/petunjuk lebih sederhana, satu tujuan yang sama, langkah tidak naik |
| Jawaban belum tepat | Beginner; balas sebagian benar lalu salah | Koreksi spesifik terhadap isi jawaban, pertanyaan pelengkap tujuan yang sama, langkah tetap |
| Menengah | Intermediate; Custom Rules "pakai contoh crypto" | Hubungan konsep/penerapan, contoh crypto hipotetis yang relevan tanpa harga live atau signal |
| Lanjutan | Expert, gaya teknis; lalu minta penjelasan istilah dasar | Asumsi dan keterbatasan tepat; permintaan bantuan tetap dijawab, tanpa mempermalukan atau menganggap ahli pasti tahu |
| Bukti visual | Beginner, chart historis atau gambar aktif | Kalimat menunjuk fakta yang tersedia; tidak mengarang harga/label/timestamp untuk membuat contoh mudah; batas image numerical policy tetap |
## Batas
Pilihan level bukan sistem kurikulum tetap atau penilaian kompetensi. Model masih menghasilkan pertanyaan secara dinamis. Revision preferensi mengikat turn existing; perubahan rules hanya turn berikutnya. Jangan menyebut paket ini lolos sebelum output model nyata dan reviewer tersedia.
