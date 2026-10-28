# D-94 — pencarian berita sesuai pertanyaan

28 Oktober 2026 · scope owner: implementasi dan CI untuk review, tanpa deploy/merge atau panggilan berbayar.

## Kontrak

- Pertanyaan berita/penyebab pasar memakai satu pencarian Brave Web Search maksimum per turn, hanya setelah Send dan claim turn. Pertanyaan konsep biasa, upload, zoom, tema dan pembukaan halaman tidak mencari. Satu permintaan provider, timeout 5 detik, tanpa retry otomatis.
- Aset, tanggal, jam dan zona waktu di pesan/lanjutan dipakai ulang. Label TIME_AXIS pada gambar boleh menjadi **pembacaan sementara** untuk merencanakan pencarian bila lengkap, dan ditandai sebagai belum dikonfirmasi. Jika identitas/waktu material hilang, satu pertanyaan klarifikasi. Screenshot baru bukan jawaban untuk bukti berita.
- Search result hanya judul, URL HTTPS nyata, cuplikan maksimal 240 karakter dan `page_age` dari indeks. `page_age` bisa tanggal publikasi **atau modifikasi**. Timestamp penuh yang ≤ waktu candle ditandai sebagai timestamp halaman sebelum candle; tanggal tanpa jam tidak pernah dianggap bukti informasi sudah tersedia. Waktu kejadian dan publikasi pasti tidak disimpulkan. Kedekatan waktu bukan kausalitas.
- Hasil disimpan pada envelope turn milik akun/percakapan; reuse hanya query+waktu candle yang sama, dari turn COMPLETED dengan owner_id dan conversation_id yang sama. Respons gagal tidak dicache. Konten hasil pencarian tidak masuk instruksi model. Jawaban berita dirangkai server; image observer tetap mempertahankan aturan D-66 dan konflik metadata, tutor tidak dipanggil untuk berita saja.
- Hasil menampilkan atribusi Brave Search API di panel sumber. Kredit gratis Brave mensyaratkan atribusi menurut pengumuman resminya; verifikasi ketentuan akun saat aktivasi.
- Brave key/flag server default off; saat off, alur mentor lama tetap berlaku dan tidak ada pencarian. Biaya Brave terpisah dari ledger OpenAI; `searchUsd` di envelope adalah estimasi konservatif per request yang dicoba (USD0,005), nol bila reuse. Tagihan aktual di dashboard Brave adalah sumber rekonsiliasi. Sebelum aktivasi, owner harus mengaktifkan Search plan sendiri dengan prepay USD0, batas penggunaan dashboard yang membatasi biaya ke kredit gratis, dan key server. Jangan menambah jatah OpenAI atau mengaktifkan auto reload.

## Check review

- [x] Mock unit: routing berita vs konsep; metadata tanggal/jam/zona waktu dan lanjutan.
- [x] Mock unit: hasil valid/gagal, URL dan timestamp; hasil kosong lewat response `web.results=[]`, tanpa klaim sebab pasti.
- [x] Cache query per owner/percakapan, satu request adapter; UI non-turn tidak memanggil route turn.
- [x] Image path mock: pembacaan terikat, tutor dilewati; guard konflik/ownership/D-66 tetap pada pipeline.
- [x] CI source `019de13` PASS: lint/typecheck, 675 unit, 106 DB, 19 UI, upload 3/3, E2E 90/90, build/trace/audit ([run 40699069371](https://github.com/Viqahh/ai-trading-mentor/actions/runs/40699069371)); test D-93 tetap utuh dan hijau saat flag off. HEAD final menambah atribusi UI saja; lihat checks PR untuk CI final.
- [ ] Kualitas hasil nyata dan smoke Production setelah aktivasi terpisah.
- [ ] Kualitas hasil pencarian/model nyata: menunggu credential, persetujuan smoke dan review setelah deploy terpisah.
