# PRD — AI Trading Mentor
Version 0.1 · 3 Oktober 2026 · Status: baseline rencana, belum implementasi

## 1. Masalah dan tujuan
User dapat melihat chart tetapi sering tidak tahu bukti apa yang perlu diperiksa, menganggap wick sebagai breakout, atau mengambil kesimpulan tanpa invalidation. Chat AI umum mudah memberi jawaban panjang dan mencampur data antar chart.

Produk adalah mentor pembelajaran trading di dalam workspace chart existing. Ia membantu user mengamati bukti, menjelaskan konsep, menguji reasoning, dan memahami ketidakpastian. Keberhasilan diukur dari kualitas belajar dan konsistensi konteks, bukan profit, win rate atau akurasi prediksi harga.

Persona meliputi user baru, user yang menguasai sebagian topik, dan user lebih tua yang membutuhkan teks serta kontrol nyaman. Tidak ada kewajiban memilih level. D-80 menambah pilihan Beginner/Intermediate/Expert di Custom Rules untuk kedalaman awal, dengan default ramah pemula; tidak ada kenaikan level otomatis atau klaim kemampuan dari pilihan tersebut. Preferensi cara menjelaskan terpisah dari kemampuan yang disimpulkan.

## 2. Posisi terhadap proyek lain
- VSignal: menghasilkan analisis/signal melalui engine tersendiri.
- AI Trading Mentor: menjelaskan chart dan mengajar reasoning.
- VMax EA: eksekusi/otomasi EA, proyek terpisah.
- AI Indicator Builder: pembuatan indikator, di luar cakupan.
Integrasi VSignal adalah expansion dan tidak menjadi prasyarat MVP.

## 3. Dua batas rilis
**MVP pembelajaran, selesai TA1–TA3:** chat trading, Custom Rules, Guide Me, Check My Analysis, latihan satu soal, satu chart historis terstruktur, upload chart dan penanganan ketidakjelasan. Materi terkurasi dan evaluator ada sejak TA1.

**Pilot terintegrasi, selesai TA4–TA5:** connector chart host, perpindahan beberapa tab, pin comparison, perbandingan dua snapshot, usability dan hardening. TA4 memerlukan akses chart host yang benar-benar tersedia. MVP tidak boleh diklaim sudah terintegrasi jika masih memakai fixture.

## 4. Requirements dan acceptance criteria
| ID | Kebutuhan | Kriteria penerimaan | Fase |
| --- | --- | --- | --- |
| FR-01 | Chat khusus pembelajaran trading | Pertanyaan trading dijawab; topik lain ditolak singkat dengan arah kembali ke belajar; ambiguity diklarifikasi | TA1 |
| FR-02 | Explain Chart / konsep | Kesimpulan dihubungkan ke bukti; observation dan interpretation terpisah | TA1–TA2 |
| FR-03 | Guide Me | Satu pertanyaan tiap langkah; jawaban user dinilai sebelum lanjut; tersedia “Jelaskan saja” dan exit | TA1–TA2 |
| FR-04 | Check My Analysis | Minta reasoning jika belum ada; koreksi spesifik, tidak sekadar menyetujui | TA1–TA2 |
| FR-05 | Practice | Satu latihan terkait topik saat ini, feedback dan penjelasan; tanpa ranking/progress dashboard | TA1 |
| FR-06 | Custom Rules | Save/Reset/Cancel bekerja; preferensi berlaku pada respons berikut; aturan dasar tetap berlaku | TA1 |
| FR-07 | Chart historis | Source, symbol, timeframe, snapshot dan zona waktu jelas; candle belum selesai ditandai | TA2 |
| FR-08 | Bukti dan anotasi | Anotasi merujuk candle/level valid; jika tidak tersedia, gunakan deskripsi tanpa anotasi palsu | TA2 |
| FR-09 | Upload chart | Preview/remove/send; gambar kabur atau metadata hilang menghasilkan uncertainty/pertanyaan; tidak diklaim live | TA3 |
| FR-10 | Multi-chart | Tab berubah memperbarui chip; pesan lama mempertahankan konteks; respons in-flight tidak salah dilabel | TA4 |
| FR-11 | Pin dan compare | Pin adalah chart pembanding; active chart tetap mengikuti tab; dua sumber tidak dicampur | TA4 |
| FR-12 | History dan retry | Conversation milik user; refresh memulihkan pesan tervalidasi; retry tidak membuat dua pesan atau menghapus input | TA1 |
| FR-13 | Pemisahan sumber | Active chart data / Historical chart data / Uploaded image tampil jujur; text-only tidak punya chip palsu | TA1–TA4 |
| FR-14 | Berita sesuai pertanyaan | Pencarian hanya untuk pertanyaan fakta eksternal terkait pergerakan; sumber aktual dan batas waktu/kausalitas tampil; tanpa feed | D-94 |

## 5. Custom Rules
Nama kontrol pada UI tetap **Custom Rules**, dengan judul panel “Preferensi Mentor”.
- Explanation style: Simple, Balanced, Technical.
- Response length: Concise, Standard, Detailed.
- Teaching behavior: step-by-step, ask-before-answer, challenge reasoning, risk/invalidation focus, suggest exercises.
- Learning focus: market structure, support/resistance, indicators, risk management, psychology, price action.
- Additional instruction opsional, maksimal 500 karakter.
Default dan precedence ada di MENTOR-CONTRACT.md. Tidak ada pilihan aggressive risk, target profit, atau guaranteed outcome.

## 6. Scope topik
Fundamental trading, struktur market, candlestick, support/resistance, indikator, risk management, psikologi, penjelasan strategi, review reasoning dan chart.
Contoh risk-reward matematis hipotetis boleh; instruksi trading personal untuk akun user, entry/TP/SL sebagai signal, eksekusi broker dan janji hasil tidak termasuk.
Pajak, personal finance dan stock fundamental tidak termasuk MVP. D-94 menambahkan pencarian berita terpicu pertanyaan terkait pergerakan pasar, dengan batas pada [spesifikasi D-94](phases/NEWS-SEARCH.md); feed permanen dan pencarian otomatis tetap tidak termasuk.

## 7. Non-goals
Tidak membangun website trading baru, engine VSignal kedua, prediksi ML sendiri, broker/MT5 integration, real-time price infrastructure, strategi profit otomatis, fine-tuning, voice, lesson catalog besar, adaptive scoring atau knowledge-gap memory lintas chat.
Connection label pada Figma bukan bukti connector tersedia. Brand, Learning hub dan status “All systems operational” bukan mandat membangun fitur baru.

## 8. UX dan non-functional requirements
Referensi desktop 1440×900; chart dominan dan panel sekitar 400px. Font nyaman, input tidak menutupi pesan terakhir, keyboard/focus jelas, target kontrol utama minimal 44px. Lihat UX-SPEC.md.
API key hanya server. Ownership diverifikasi pada setiap read/write. Structured output lolos schema dan pemeriksaan semantik sebelum ditampilkan. Tidak ada raw model output fallback.
Target awal, belum hasil ukur: feedback loading dalam 300ms lokal; p95 respons tervalidasi text ≤15 detik dan image ≤30 detik pada benchmark pilot. Timeout keras text 30 detik, image 60 detik. Ubah target setelah benchmark dengan alasan terdokumentasi.
Budget token/call dan error contract ditetapkan sebelum API nyata dipakai.

## 9. Release gates
- Semua invariant kritis pada evaluation set lulus, termasuk 5 pengulangan per kasus AI kritis.
- Minimum 90% jawaban memenuhi rubric pendidikan pada pilot set; bukan angka accuracy prediksi.
- Tidak ada temuan kritis ownership/secrets, pencampuran chart atau fabricated numeric claim pada set yang diperiksa.
- Usability dengan minimal 3 tester: masing-masing mencoba Save rules, Guide Me dan chart ambiguity; TA4 tambah switching/compare.
- Keterbatasan screenshot vision dinyatakan; lolos set evaluasi tidak menjamin semua gambar dibaca benar.
- Tidak menampilkan fitur future sebagai bekerja atau memakai fixture sebagai data live.

## 10. Dependensi dan asumsi
Source Figma/export code, repo host, authentication, API chart, hak penggunaan data dan materi trading belum tersedia dalam sesi ini. TA0 mengaudit semuanya. Mulai lokal dengan snapshot historis yang diberi label dan fixture terdokumentasi; integrasi host memakai adapter tanpa mengubah core mentor.
Supervisor/stakeholder bertugas mengonfirmasi tujuan penggunaan dan materi. Ketidakjelasan connector tidak menghalangi spec, UI lokal, dan pembelajaran berbasis screenshot.
