# Kalender ekonomi · review terpisah dari rollout beta

- [x] Intent ASK/EXPLAIN_DIRECTLY untuk pertanyaan jadwal hari ini tanpa attachment/snapshot. Contoh “high impact news hari ini apa?” atau “kalender ekonomi gold hari ini?”. Pertanyaan sebab candle mengikuti jalur lama.
- [x] Jadwal deterministic dari feed kandidat Trading Economics. Filter impact 3, tanggal WIB, dan event AS/USD untuk pertanyaan gold/USD. Tampilkan sampai lima event sesuai urutan jam, jumlah sisanya, status, aktual, forecast, previous dan sumber. Jam tak pasti dan nilai kosong tetap ditandai.
- [x] Turn tetap melalui kepemilikan, permit dan batas turn yang ada, dan disimpan serta direplay lewat jalur biasa. Tidak ada Brave, model atau ledger AI untuk jawaban kalender. Data kosong terverifikasi berbeda dari feed mati/gagal.
- [x] Kalender Investing.com Indonesia tersedia lewat tautan di jawaban. Embed widget menyusul setelah persetujuan ketentuan embed. Tidak ada pengambilan data dari halaman/widget.
- [x] Tes lokal dengan HTTP mock. CI memverifikasi integrasi turn dan replay pada DB terisolasi.
- [ ] Konfirmasi paket Trading Economics, hak menampilkan dan menyimpan data dalam riwayat, harga dan kuota. Verifikasi feed nyata pada environment uji sebelum mengaktifkan di Production.

Default off lewat `MENTOR_ECONOMIC_CALENDAR_ENABLED`. Key server-side `TRADING_ECONOMICS_API_KEY`, header Authorization ke host tetap. Permintaan feed global satu rentang UTC yang mencakup hari WIB, cache revalidasi 5 menit, timeout 5 detik. Tidak ada retry otomatis atau fallback ke Brave/model. Kuota API eksternal terpisah dari ledger beta, jadi wajib diset di provider sebelum aktivasi. Rollback lewat flag off pada deployment baru.

Referensi [feed](https://docs.tradingeconomics.com/economic_calendar/snapshot/) · [kolom](https://docs.tradingeconomics.com/economic_calendar/schema/) · [widget](https://id.investing.com/webmaster-tools/economiccalendar).
