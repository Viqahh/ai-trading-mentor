# D-61 — perbaikan UI dari mini-UAT owner (offline)

Baseline yang diperiksa: `56d72b350f20dc5579801722f7efa16e4888524e`. Temuan owner 12 Oktober 2026 sekitar23:37–23:44 WIB. Codex membaca source; tidak menjalankan browser Mac atau mengubah aplikasi.

Revisi scope owner23:49 WIB: cakupan UX diperluas dalam **batch yang sama**. User menghentikan UAT pada kontrol yang tidak dapat dikenali; setelah fix, Claude menyiapkan satu sesi retest singkat.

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

### B. Perbaiki discoverability dan susunan seluruh UI mentor dalam batch ini

**Ini perluasan batch yang sama**, bukan milestone/handoff kedua. Owner menegaskan Mode dan label tampak seperti teks biasa dan tidak diketahui dapat diklik. Gunakan skill desain/front-end yang tersedia di sesi Claude: baca SKILL.md yang sesuai, lalu terapkan pada UX ini. Jika skill tersebut tidak tersedia, katakan singkat dan lanjut memakai docs/UX-SPEC.md; jangan menunda, memasang library baru, atau mengklaim memakai skill yang tidak ada.

Baca UX-SPEC dan referensi Figma/screenshot user yang sudah ada sebelum mengubah tampilan. Pertahankan mentor edukasi yang tenang: panel380–420px pada desktop yang cukup lebar, warna#161616/#242424, body16px tanpa font tipis, aksen emas seperlunya. Layout header/context auto, chat minmax(0,1fr), composer auto. Jangan membuat mockup terpisah atau mengulang scaffolding. Sapu seluruh kontrol yang sudah ada di UI mentor, bukan hanya tombol yang dikeluhkan, lalu implementasikan perbaikan yang terbukti perlu.

Bukti source tambahan: summary Mode, image label dan Bukti gambar memakai display:flex; marker disclosure bawaan tidak terlihat jelas dan tidak ada chevron eksplisit. Pointer saja tidak cukup memberi tahu user bahwa teks dapat diklik.

Target UX yang konkret:

- **Mode:** kontrol terlihat sebagai tombol/menu, misalnya **Pilih mode ▾**, dengan mode aktif yang jelas. Klik/Enter/Space membuka pilihan; state terbuka/tertutup terlihat. Setelah chat aktif, pilihan ringkas; collapse menyisakan kontrol reopen, bukan tulisan ambigu.
- **Gambar aktif:** thumbnail/status pendek dan indikator **bukan live** tetap tampak. Metadata/waktu/konfirmasi dibuka lewat kontrol **Detail gambar ▾** yang jelas. Jangan membiarkan panel metadata permanen mengambil mayoritas tinggi chat saat tertutup.
- **Label:** bedakan kontrol **Periksa label (3) ▾** dari badge status konfirmasi. Penjelasan singkat menyatakan pilihan baru dipakai setelah pesan dikirim. State dipilih/belum dikirim dan sudah terkonfirmasi terlihat sesuai hasil A, tidak selalu menulis belum dikonfirmasi. Tombol/indikator tidak mengesahkan label otomatis.
- **Bukti gambar/chart:** disclosure jelas dapat dibuka, ada ikon/label/action affordance dan fokus keyboard; provenance tetap dapat dibaca.
- **Custom Rules, upload/ganti/hapus, Kirim, retry, metadata Tidak tahu dan mode actions:** konsisten sebagai kontrol yang dapat dioperasikan; label, state disabled/loading/error jelas. Kontrol Pin/Compare yang belum tersedia jangan tampak dapat dipakai tanpa penjelasan yang terlihat. Tidak mengimplementasikan fitur TA4 baru.
- **Chat/composer:** chat memperoleh ruang yang benar-benar berguna, input/Kirim dapat dijangkau. Details/list panjang scroll sendiri. Jangan mengecilkan font, menurunkan target tombol di bawah44px, atau menyembunyikan konfirmasi. Jangan mempertahankan ruang chat100px sekadar agar assertion lama hijau.

Reproduksi kondisi screenshot owner di zoom100%, Mode terbuka/tertutup; catat viewport nyata. Verifikasi1440×900/1280×800/1024×768/390×844 yang sesuai UX-SPEC, termasuk200% dan keyboard. Pakai CSS/native details/React existing; native disclosure tetap boleh dipakai tetapi harus terlihat sebagai kontrol. Tidak perlu state framework, dependency, atau dialog generik baru.

Audit UX berarti mengerjakan kontrol terkait yang benar-benar ada dan bermasalah. Hindari redesign seluruh produk, fitur baru, atau perubahan behavior/prompt/provider nyata di luar A. Jika menyentuh beberapa TSX, jalankan checklist React/accessibility skill yang tersedia; jangan membangun sistem baru untuk audit ini.

### C. Agent menguji dahulu, owner melakukan satu retest

Tambahkan regression yang gagal sebelum fix: pilihan benar terkirim; tampilan tidak lagi menolak konfirmasi yang ada; follow-up dan refresh memulihkan konfirmasi pada observasi yang sama; empty-confirm dapat dilepas; gambar/observasi baru tidak mewarisi; retry memakai input asli. Gunakan e2e yang sudah ada, provider tiruan, dan pemeriksaan request/evidence. Jangan melonggarkan assertion.

Claude mengecek seluruh alur yang dapat diuji offline sebelum meminta owner retest: upload/remove, konfirmasi dan refresh/follow-up, metadata UNKNOWN, retry/input asli, file buruk, mode/disclosure, keyboard dan layout. Provider tiruan tetap membaca CLEAR; jangan mengklaim tes buram/bukan-chart model dari UI mock. Gunakan bukti live yang sudah ada untuk kualitas model.

Tambahkan regression untuk kontrol disclosure yang terlihat dan dapat dioperasikan; jangan sekadar menguji click pada teks yang tersembunyi. Pertahankan request/evidence regression bagian A. Periksa daftar label panjang, Mode/Detail tertutup dan terbuka, input tetap reachable, focus visibility, tanpa scroll horizontal. Screenshot sebelum/sesudah diperlukan; Safari nyata hanya disebutPASS bila diperiksa.

Jalankan lint/typecheck, checks unit/e2e yang relevan dan build jika aplikasi berubah. DB suite hanya jika jalur server/DB berubah; tidak ada reset. Update D61-ACCEPTANCE-UAT, STATUS dan WORK-NEXT dengan hasil nyata. Commit/push non-force. Berikan URL lokal, screenshot hasil audit, daftar alur yang sudah benar-benar diperiksa, dan maksimal3 langkah retest owner: (1) temukan Mode/Detail tanpa petunjuk tersembunyi, (2) centang harga → kirim → follow-up/refresh dan lihat status konsisten, (3) nilai kenyamanan chat/composer pada100% serta200%. Alur owner yang belum sempat dicoba jangan ditandaiPASS; kasus teknis lainnya dicek agent melalui test/mock yang sudah ada.

**Tanpa API OpenAI/Gemini/COUNT, perubahan prompt ta2-p6/ta3-o2/ta3-p5, approval, ledger, default model, billing, flag produksi, migration baru, reset/restartDocker, VSignal, merge atau deploy.** Image tetap hanya aktif di proses dev mock. Formal acceptance belum diberikan. Jangan menjalankan ulang24slot gambar atau46slot text untuk UI ini.
