# D-61 — perbaikan UI dari mini-UAT owner (offline)

Baseline yang diperiksa: `56d72b350f20dc5579801722f7efa16e4888524e`. Temuan owner 12 Oktober 2026 sekitar23:37–23:44 WIB. Codex membaca source; tidak menjalankan browser Mac atau mengubah aplikasi.

## Yang benar-benar ditemukan

1. **Layout pada zoom100% terlalu penuh.** Screenshot owner menunjukkan panel gambar/metadata/composer mengambil banyak ruang chat, bahkan ketika Mode ditutup. Tulisan disclosure label tampak seperti teks biasa sehingga sulit dikenali sebagai kontrol.
2. **Status konfirmasi menyesatkan dan pilihan direset.** Owner menyatakan sudah centang lalu kirim tetapi tetap melihat belum dikonfirmasi/tidak tersimpan.

Bukti source:
- `MentorApp.post` memasukkan `confirmed:{observation_id,label_ids}` dalam selector gambar; lalu sukses kirim menjalankan `setConfirm([])`. Refresh memulihkan gambar, tetapi tidak memulihkan pilihan konfirmasi.
- `ActiveImage` memakai teks statis **belum dikonfirmasi** tanpa memeriksa konfirmasi yang telah dikirim.
- `testDoubleProvider.out` selalu menulis **label belum dikonfirmasi** pada SUMMARY, meskipun menerima confirmed_labels dan meng-cite label pada OBSERVATION.
- `ImageFacts` baru menunjukkan **label dikonfirmasi user** di disclosure Bukti gambar untuk evidence yang dikonfirmasi. Jadi instruksi bahwa mock wajib menampilkan harga di paragraf utama adalah keliru.
- Request asli memang tersedia melalui `mentor_turns.request_input` dan GET conversation. **Belum ada bukti bahwa konfirmasi hilang di DB atau provider mengabaikan request.** Pisahkan bug tampilan/reset dari kemungkinan kegagalan kirim yang harus direproduksi.

Progress owner: upload/remove dan munculnya jawaban telah dilakukan; konfirmasi bermasalah menurut owner; layout100% belum diterima. Alur lain dan formal acceptance tetap pending. Ini tidak membuka kembali eval text/image yang telah selesai.

## Prompt siap kirim ke Claude — satu batch

Perbaiki dua temuan mini-UAT ini dengan Ponytail full. Cek status/HEAD/remote, fast-forward non-force dan pertahankan perubahan owner. Baca catatan ini sebelum mengedit. Kerjakan sampai perbaikan dan URL lokal siap diuji ulang; jangan meminta owner mengulang centang pada kode lama.

### A. Telusuri konfirmasi sekali, lalu perbaiki akar masalah

Dengan provider tiruan dan key kosong, reproduksi upload → send → centang harga64,250.5 → send → jawaban → follow-up → refresh. Periksa body POST confirmed.observation_id/label_ids, request_input yang tersimpan, envelope evidence dan GET. Jangan mengklaim DB kehilangan data hanya dari caption statis. Jika body hilang, perbaiki di jalur bersama yang benar.

Untuk gambar dan observation_id yang sama, pilihan yang telah dikirim harus tetap terlihat dan dapat dipakai pada pesan selanjutnya serta pulih setelah refresh. Manfaatkan request_input yang sudah tersimpan; jangan tambah tabel, endpoint, save framework atau dependency. Pilihan yang belum dikirim jangan dinyatakan sebagai fakta terkonfirmasi. Konfirmasi kosong yang sengaja dikirim harus menghapus pilihan aktif, bukan memunculkan pilihan lama lagi.

Konfirmasi terikat snapshot/observation, bukan nama label atau harga. Ganti gambar/observasi, Belajar tanpa gambar, atau CONTEXT_CHANGED harus melepas pilihan lama; jangan menyetujui label secara otomatis. Replay/retry tetap memakai input asli/hash, bukan pilihan composer yang berubah.

Perbaiki caption panel agar membedakan label belum dikonfirmasi, pilihan belum dikirim, dan label yang sudah dikonfirmasi. Perbaiki kalimat provider tiruan agar sesuai confirmed_labels; jangan mengubah prompt/model nyata. Pastikan evidence label terkonfirmasi tetap jelas, tanpa memaksa mock menampilkan nominal di semua paragraf.

### B. Ringkas composer tanpa menghilangkan kontrol

Reproduksi kondisi screenshot owner pada zoom100%, Mode terbuka dan tertutup. Catat viewport nyata. Ringkas gambar aktif menjadi thumbnail/status singkat; metadata, label dan waktu berada dalam Detail gambar yang jelas dapat dibuka dengan mouse maupun keyboard, dengan indikator buka/tutup. Pertahankan provenance bukan live dan akses ke konfirmasi. Mode tertutup tidak menyisakan ruang kosong yang tidak perlu.

Chat harus mendapat ruang yang berguna dan dapat di-scroll; input/Kirim tetap dapat dijangkau. Details yang panjang punya scroll sendiri. Jangan mengecilkan font atau tombol di bawah aksesibilitas, menyembunyikan konfirmasi, atau membatasi chat ke ambang100px hanya agar tes hijau. Gunakan CSS/native details/pola React yang sudah ada, tanpa UI library atau redesign seluruh aplikasi.

### C. Bukti dan penutupan

Tambahkan regression yang gagal sebelum fix: pilihan benar terkirim; tampilan tidak lagi menolak konfirmasi yang ada; follow-up dan refresh memulihkan konfirmasi pada observasi yang sama; empty-confirm dapat dilepas; gambar/observasi baru tidak mewarisi; retry memakai input asli. Gunakan e2e yang sudah ada, provider tiruan, dan pemeriksaan request/evidence. Jangan melonggarkan assertion.

Periksa layout100% dan200%, desktop serta390×844, disclosure keyboard dan daftar label panjang. Ambil screenshot sebelum/sesudah. Safari nyata hanya disebutPASS bila diperiksa; jika belum, owner retest.

Jalankan lint/typecheck, checks unit/e2e yang relevan dan build jika aplikasi berubah. DB suite hanya jika jalur server/DB berubah; tidak ada reset. Update D61-ACCEPTANCE-UAT, STATUS dan WORK-NEXT dengan hasil nyata. Commit/push non-force. Berikan URL lokal serta langkah ulang singkat khusus konfirmasi/layout.

**Tanpa API OpenAI/Gemini/COUNT, perubahan prompt ta2-p6/ta3-o2/ta3-p5, approval, ledger, default model, billing, flag produksi, migration baru, reset/restartDocker, VSignal, merge atau deploy.** Image tetap hanya aktif di proses dev mock. Formal acceptance belum diberikan. Jangan menjalankan ulang24slot gambar atau46slot text untuk UI ini.
