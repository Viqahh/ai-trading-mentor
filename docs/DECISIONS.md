> **D-103 lanjutan, 9 Desember 2026 — ketentuan berversi dan hapus akun.**
> - **Consent berversi:** riwayat per versi (PK user+versi, insert-only); scope menyimpan versi wajib (`beta-2`); versi kode ≠ database → AI ditahan untuk semua (fail-closed). Halaman yang menampilkan versi lama tidak bisa menyetujui versi baru. service_role tidak mendapat hak baru.
> - **Hapus akun:** permintaan oleh pengguna sendiri lewat `auth.uid()`, diproses manual oleh pengelola; tidak ada penghapusan otomatis.
> - **Email:** hanya "SMTP belum dikonfigurasi" yang diberi pesan khusus; batas kirim tetap dijawab pesan umum agar keberadaan akun tidak terbongkar.
> - **Market tetap internal** (keputusan owner 10 Des: lisensi data untuk pengguna lain adalah urusan kantor). Akun eksternal: tutor, konsep, gambar dan berita; tanpa harga/skenario/aset aktif dan tanpa chart historis.

> **D-103 Luna AI, 9 Desember 2026 — rilis Production.** Permintaan owner: ganti merek, akses beta otomatis, adapter DeepSeek, perbaikan format jawaban.
> - **Merek:** nama tampil "Luna AI" (wordmark teks, judul, login/signup, panel, Custom Rules, admin, nama diri tutor). Prompt `ta2-p15`→`ta2-p16`, `ta3-p20`→`ta3-p21` hanya karena nama diri. Nama repo, tabel, identifier internal dan domain tetap; dokumen lama tidak ditulis ulang.
> - **Beta otomatis:** RPC `mentor_beta_self_enroll()` (SECURITY DEFINER, identitas dari `auth.uid()`, execute hanya `authenticated`; service_role tidak bertambah). Butuh email terverifikasi, maksimal 7 aktif termasuk akun lama, lock advisory yang sama dengan admin ADD/RESUME, idempoten, akun dijeda tidak diaktifkan ulang. Sakelar `mentor_ai_scopes.beta_self_enroll` (default false). Penuh → pesan "beta penuh" tanpa janji. Signup terbuka lewat `MENTOR_SIGNUP_OPEN=on`. Kuota/plafon tidak berubah.
> - **Market eksternal:** tetap hanya akun internal (lisensi Twelve Data/Binance mencakup penggunaan internal). Akun lain melihat keterangan di UI; pertanyaan market dijawab teks tetap tanpa model/provider.
> - **Ketentuan beta** direvisi untuk pengguna eksternal (Brave, akses pengelola ke percakapan, 7 slot, kuota, market internal). Consent tidak berversi: dua akun internal tetap memakai consent lama.
> - **DeepSeek:** adapter teks `deepseek-flash`/`deepseek-v4-pro` (json_object, thinking off, biaya dari usage DeepSeek dengan tarif peak/off-peak, reservasi worst case). Default OpenAI; pilihan DeepSeek ditolak dengan pesan bagian yang kurang, dan konfigurasi lengkap pun ditolak sampai smoke nyata. Tanpa failover diam-diam. **Adapter diuji dengan mock; integrasi DeepSeek nyata menunggu key.**
> - **Format jawaban:** renderer Markdown bersama (`src/mentor/ui/markdown.tsx`) untuk semua jawaban AI: bold/italic/code/tautan http(s)/daftar/blok kode sebagai elemen React, tanpa `dangerouslySetInnerHTML`; HTML mentah tetap teks, tautan `javascript:`/`data:` bukan anchor. Jawaban tersimpan tidak diubah. Akar masalah: `SectionText` menampilkan teks mentah.
> - **Berita:** "Kenapa saham BEI turun?" kini mencari berita (sebelumnya jatuh ke tutor). Prompt `news-s9` tidak berubah.

> **D-101 penyampaian jawaban ringkas, 30 November 2026 — lokal.**
> - **Market:** jawaban kini satu ringkasan deterministik dalam bahasa awam: tren, apakah skenario memenuhi syarat, dan alasan utama (kode `WaitCode`). Angka dan level hanya ada di kartu. Alasan teknis dan level setup yang ditolak dipindah ke "Detail perhitungan". Pertanyaan harga dibuka dengan harga dan waktunya. Data replay disebut "rekaman, bukan kondisi saat ini". Aturan `mkt-rules-2` tidak berubah, dan tidak ada panggilan model baru.
> - **Preferensi:**
>   - Panjang "standard" menambah satu kalimat tentang langkah berikutnya.
>   - Gaya "technical" atau panjang "detailed" menambah satu kalimat alasan teknis.
>   - Preferensi tidak pernah mengubah angka atau keputusan skenario.
>   - Instruksi tambahan dan bahasa (hanya Indonesia) tidak berlaku untuk market. Drawer Custom Rules kini menyatakan cakupan ini.
> - **Konsep/gambar:** prompt diubah ke `ta2-p15`/`ta3-p20`. Default ringkas menjadi 1–3 kalimat pendek, dan `follow_up` null kecuali di Guide/Practice atau bila klarifikasi benar-benar diperlukan. Alur konfirmasi label dan validator tidak berubah.
> - **Berita:** `news-s9` sudah sesuai (langsung ke inti, sitasi di dekat klaim, provenance di "Sumber & detail", `follow_up` null, aturan "ramai"), jadi tidak diubah. Preferensi gaya tidak dipakai di jalur berita.

> **D-99 koreksi review `0ac5b4c`, 30 November 2026.** Jendela weekend global (Jumat 20:00 → Senin 00:00 UTC) dihapus karena tidak didukung jadwal sesi provider atau instrumen yang diverifikasi; repro Minggu 23:00 yang hilang lolos tanpa isu. Kini setiap gap dilaporkan sebagai "belum terverifikasi" dan memblokir skenario serta peringkat. Keterbatasannya: belum ada jadwal sesi terverifikasi untuk Twelve Data maupun instrumen forex/metals, jadi window H1 (120 candle ≈ 5 hari) yang melintasi weekend akan WAIT sampai jadwal per provider/instrumen ditambahkan dari dokumentasi resmi beserta tesnya. Crypto (Binance 24/7) tidak terdampak bila datanya kontinu.

> **D-99 koreksi review `c3f9c91`, 30 November 2026.** Empat blocker diperbaiki tanpa fitur baru; admin JWT/ACL tidak diubah.
> 1. Akses market fail-closed per jalur permit:
>    - beta: scope enabled + anggota aktif + consent;
>    - Production owner: member id + scope enabled + consent;
>    - preview/permit lain dan hosted tanpa permit ditolak;
>    - lokal hanya dengan demo eksplisit `MENTOR_MARKET_MOCK=1` (mock tidak pernah aktif di Vercel).
> 2. Candle dan quote memakai cache terpisah. Quote maksimal 60 detik; hit cache bersama memakai `expires_at` aslinya. Quote hilang, tidak valid, bertimestamp masa depan, atau gagal diperbarui menghasilkan ERROR. Hanya FRESH (candle ≤1 interval dan quote ≤60 detik) yang dapat menghasilkan skenario; drift hanya diukur terhadap quote FRESH. Label kedaluwarsa kartu mengikuti jam lokal.
> 3. Gap hanya dimaafkan di jendela weekend forex/metals (Jumat 20:00 → Senin 00:00 UTC). Jeda harian dan libur yang belum terverifikasi dihitung sebagai gap. Setiap isu data memblokir skenario dan peringkat.
> 4. Penjelasan AI kini kualitatif (`market-s2`): tidak boleh ada angka apa pun. Level hanya dirender dari server. Setiap kalimat terikat pada instrumen yang disebut dan side-nya.

> **D-100 berita pasar Indonesia, 30 November 2026.** Permintaan owner: jalur berita D-94/D-98 mencakup IHSG (indeks) dan saham BEI (BBCA, BBRI, BMRI, TLKM, ASII) sebagai aset terpisah; indeks tidak dibaca sebagai saham dan sebaliknya. Pencarian Brave untuk aset Indonesia memakai `country=ID`, `search_lang=id` dan kata kunci Indonesia; sumber resmi BEI/OJK/BI/emiten diberi peringkat lebih tinggi. Prompt `news-s8` → `news-s9` (aturan indeks vs saham, “ramai” = pemberitaan). Validator menolak klaim volume/arus beli dari jumlah berita dan angka harga/level IHSG/saham dari berita; setiap jawaban “ramai” membawa catatan bahwa dasarnya pemberitaan. Harga/analisis teknikal saham Indonesia tidak diaktifkan (tidak ada feed berizin bertimestamp); pertanyaan harga/skenario dijawab jujur sebagai tidak tersedia. Batas biaya, kuota dan satu pencarian per turn tidak berubah. Belum diuji dengan Brave nyata.

> **D-99 Market & Trading Scenarios MVP, 30 November 2026.** Permintaan owner mengubah batas lama secara sempit: mentor boleh menampilkan **skenario edukatif entry/SL/TP yang dihitung server** dari satu aturan tertulis (`mkt-rules-1`, docs/phases/MARKET-SCENARIOS.md) pada candle tertutup watchlist 7 aset (M15/H1). Model tetap dilarang membuat level/arah/angka sendiri; penjelasan AI opsional hanya boleh mengutip angka snapshot yang dicantumkan (validator `checkMarketDraft`), jika gagal tampil teks server. Tanpa order, broker, auto trading, position sizing, confidence/probabilitas atau win rate. Data: Twelve Data (forex/metals, kunci server) dan Binance public market data (crypto), cache publik bersama, kredit provider per menit/hari di DB terpisah dari plafon USD OpenAI/Brave, cool-down 429/418 tanpa retry, flag default OFF + kill switch, mock DEMO hanya non-Production. Akses market memakai keanggotaan beta + consent yang ada. Admin beta minimal: gerbang env `MENTOR_BETA_ADMIN_IDS` + tabel `mentor_beta_admins` (owner SQL), RPC `mentor_beta_admin_apply(p_op, p_email)` dan `mentor_beta_admin_list()` yang mengaudit setiap panggilan admin dan menjaga batas 7. **Koreksi review 30 Nov:** versi awal menerima identitas lewat parameter `p_admin`; uji role asli di Supabase lokal membuktikan pemegang service_role dapat memalsukan admin. Kini identitas = `auth.uid()` dari JWT sesi pengguna, tanpa parameter identitas; execute hanya `authenticated` (server memanggil dengan client sesi admin), anon/service_role ditolak, non-admin ditolak sebelum tulis apa pun. Kedua RPC itu satu-satunya fungsi `mentor_*` SECURITY DEFINER (search_path kosong): versi invoker akan memerlukan tulis service_role pada `mentor_beta_accounts` dan baca `auth.users`, hak yang dicabut D-97. `mentor_beta_add_account` tetap tertutup. Shortcut pembuka menjadi Guide Me/Check My Analysis/Practice; Explain Chart tetap sebagai aksi. Integrasi provider nyata belum diuji.

> **D-98 koreksi prioritas waktu, 28 November 2026.** Follow-up memakai aturan penggantian field yang sama dengan klarifikasi: “hari ini” memilih hari baru pada zona yang berlaku tanpa jam candle warisan; “sekarang” memilih pencarian terkini; tanggal/jam baru mengganti komponen lamanya. Tanpa waktu baru, konteks historis tetap. Koreksi ini menjawab repro setelah `bf866fb` tanpa mengubah biaya, sumber, atau validator.

> **D-98 koreksi review, 27 November 2026.** Follow-up berita kini memerlukan rujukan kelanjutan yang nyata; kata umum seperti “bagaimana”, “kenapa”, atau “itu” tidak cukup. Service membawa waktu/instrumen dari turn berita sebelumnya untuk kelanjutan historis. Validator mengecualikan penyangkalan harga live yang jelas dari guard klaim afirmatif, tanpa mengubah validasi angka dan sumber. Perubahan terbatas pada dua regresi review `115eb217`.

> **D-98 — pengalaman berita market, 26 November 2026.** Permintaan owner memperluas D-94 dari berita per aset dan candle ke pertanyaan market terkini, topik makro, perbandingan, dan follow-up dalam percakapan. Jalur Brave, batas satu pencarian/turn, cache, reservasi, ledger, dan validasi sumber tetap dipakai. Kontrak presentasi berubah: jawaban langsung dengan sitasi tautan, detail pencarian terlipat; prompt dan validator diselaraskan agar SUMMARY ringkas yang bersumber tetap valid. Tidak menambah feed harga live, scanner, provider, atau database.

# D-97 — Paket A beta undangan diimplementasikan dengan flag mati (8 November 2026, menunggu review)

**Konfigurasi disetujui owner (8 November 2026):** teks 10/hari–100/bulan, gambar 2/hari–10/bulan, pencarian berita baru 3/hari–30/bulan (cache tidak memakai kuota), USD0,50/akun/bulan, USD5/bulan global termasuk OpenAI dan Brave, sama untuk owner dan supervisor, maksimal 7 akun, tanpa expiry otomatis, kill switch tetap. Belum mengaktifkan Production atau membeli paket layanan.

Implementasi [BETA-A](phases/BETA-A.md) dengan tiga koreksi owner: Brave jalur lama ditutup lewat kode dan prasyarat env (bukan expiry), setiap reservasi beta mengikat turn, attempt token dan lease yang hidup, dan reservasi berbayar yang tercatat dihitung terpakai walaupun pengirimannya belum terbukti. Kuota dan plafon hanya dari approval `BETA` yang belum ada; tidak ada nilai default, dan angka USD20 dll. bukan izin pengeluaran. Versi prompt per turn dicatat di `envelope.prompt_versions` (tutor; sintesis berita bila berjalan); versi observer belum.

# D-96 — COUNT gratis untuk request baru; ledger lama dipertahankan (5 November 2026, dirilis 8 November)

Audit baca-saja menemukan USD2,112 dari committed USD2,2586438 adalah reservasi 88 baris COUNT (USD0,024 per baris, `cost_usd` kosong); biaya GENERATE terhitung USD0,1466438. Reservasi itu benar saat tarif COUNT tidak diketahui, tetapi [Help Center OpenAI](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens) kini menyatakan endpoint itu gratis (dibaca 5 November 2026; satu sumber resmi, belum dicocokkan dengan tagihan). Owner memilih tarif COUNT 0 untuk request baru dan opsi A: ledger lama tidak diubah.

- `input_token_count_usd_per_request: 0` hanya di `evals/openai-approval-production.json`; hanya nilai 0 eksplisit yang menghasilkan `cost_usd: 0`, termasuk COUNT gagal. Tarif lain tetap `null` dan reservasinya tetap dihitung; field tidak ada tetap ditolak; GENERATE tanpa usage tetap mempertahankan reservasi. Biaya kosong bukan nol.
- COUNT tetap dihitung terhadap batas HTTP. USD5, 125 generasi, expiry, dan kill switch tidak berubah.
- **Committed historis masih mencakup reservasi COUNT lama dan bukan biaya aktual.** Sisa USD di panel tetap konservatif. Biaya GENERATE adalah token provider × harga approval, belum dicocokkan dengan tagihan; Brave di luar ledger ini.
- Batas terburuk per turn sesudah rilis: TEXT USD0,0048 (sebelumnya 0,0528), IMAGE USD0,0904 (sebelumnya 0,1624). Angka lama di dokumen sebelumnya adalah riwayat.

# D-95 — batas periode Production 21 hari (4 November 2026, diterapkan)

Owner menyetujui perpanjangan AI Production sampai 11 November 2026 11:22:00 UTC. `mentor_production_state` membatasi expiry paling lama 14 hari sejak aktivasi, sehingga mengubah expiry saja membuat akses tetap nonaktif. Owner memilih menaikkan batas menjadi 21 hari lewat migration; menggeser aktivasi atau menghapus batas ditolak. Ini mengganti angka 14 hari dari D-74; total USD5 / 250 HTTP / 125 generation dan seluruh pemakaian tercatat tetap. Tidak ada perpanjangan otomatis; expiry berubah hanya lewat keputusan owner. Teks persetujuan awal di `evals/openai-approval-production.json` adalah catatan sejarah D-74 dan tidak diubah.

# D-94 — Pencarian berita sesuai pertanyaan (28 Oktober 2026, persiapan review)
- Permintaan owner memperluas batas PRD §6 untuk pertanyaan penyebab pergerakan pada waktu tertentu. Tetap tutor, bukan feed/signal. Satu adapter Brave Search Web, satu request maksimal per turn, hanya saat intent berita dan identitas aset/waktu cukup; hasil adalah data tidak tepercaya. Tidak memakai browsing milik Codex di runtime.
- Tarif Search yang diperiksa pada dokumentasi resmi Brave: USD5/1.000 request; kredit USD5/bulan (sekitar 1.000 request), tanpa paket gratis mandiri. Aktivasi meminta kartu, prepay USD0 tersedia. Tidak ada pendaftaran, pembelian, aktivasi billing, key atau panggilan berbayar dalam perubahan ini. Search adalah biaya **terpisah** dari ledger OpenAI Production dan perlu batas penggunaan di dashboard sebelum diaktifkan.
- `page_age` Brave adalah tanggal halaman berdasarkan publikasi **atau perubahan**, bukan bukti waktu publikasi. Hasil di luar atau tanpa waktu yang dapat dibuktikan sebelum candle tidak dipakai sebagai informasi yang tersedia saat candle. Hubungan kausal tetap dugaan. Source URL hanya dari respons provider yang tervalidasi.
- Prompt/validator gambar D-66, ownership, snapshot, approval/ledger/kill switch Production tidak dilonggarkan. News off tanpa env+key; mekanika diuji mock, kualitas hasil nyata memerlukan smoke terpisah.

- **Koreksi review Claude atas `54de123` (sebelum aktivasi):** pemicu "kenapa … turun/naik/merah" juga menangkap pertanyaan konsep ("Kenapa harga bisa turun setelah breakout gagal?" → "Aset apa?"; "RSI" dibaca sebagai aset; gambar Smartin "Kenapa harga turun pada bagian ini?" → hanya ditanya tanggal, tutor dilewati). `routeNews`: permintaan berita eksplisit ("ada berita apa…", atau lanjutan waktu atas permintaan itu) boleh klarifikasi; pertanyaan penyebab hanya mencari bila aset + tanggal + jam + zona lengkap, selain itu jawaban mentor biasa tanpa pencarian. Istilah indikator (RSI, MACD, EMA, SMA, MA, ATR) tidak dipakai sebagai aset. Regression unit + `runTurn` DB gagal pada `54de123`. Jawaban berita tetap ringkasan tetap + daftar sumber (tanpa rangkuman model).
- **Review 2 (29 Oktober 2026, sebelum aktivasi):** (1) field dibaca per sumber, bukan gabungan teks: permintaan baru hanya dari pesannya sendiri (repro "Kenapa BTC turun …" setelah Tesla mencari Tesla pada `fb67c16`), nilai ganda dalam satu pesan → klarifikasi; (2) kelanjutan hanya dari turn klarifikasi berita tepat sebelumnya lewat `news_request` di envelope, tanpa syarat kata waktu; (3) UTC±hh:mm (menit 00/30/45) didukung, teks zona tidak lagi dibaca sebagai jam (UTC+05:30 sebelumnya menjadi +5), offset lain diklarifikasi; (4) berita gambar diroute di pipeline gambar setelah resolusi metadata, dengan action/pesan asal dan symbol efektif (UNKNOWN tidak menghidupkan klaim); (5) **perubahan kontrak biaya:** jawaban berita bersumber kini memakai satu sintesis model (`news-s1`) lewat provider turn yang sudah dibudget dan tercatat di ledger, bukan 0 panggilan; klarifikasi/tanpa sumber tetap 0. Budget total, approval dan reservasi alur tidak berubah. Rincian dan biaya di spec NEWS-SEARCH.
- **Review 2 HOLD → koreksi (29 Oktober 2026):** (1) pada kelanjutan RESOLVE, resolusi symbol menggantikan aset di pesan asal (LABEL ETH → ETH; UNKNOWN → tanya aset, 0 pencarian); pesan baru tetap boleh menyebut aset lain. Ditemukan saat menguji: turn RESOLVE yang berakhir NEEDS_CONTEXT tidak dihitung sebagai resolusi efektif, sehingga konflik ditanyakan lagi; kini COMPLETED dan NEEDS_CONTEXT dihitung (`RESOLVED_TURN`, juga di GET). (2) Validator sintesis mewajibkan SUMMARY, INTERPRETATION ber-ref dan berhedging, dan melarang INTERPRETATION setelah "sumber belum cukup" — pemeriksaan struktural, bukan bukti makna. (3) Kandidat aset = nama + ticker, alias dihitung sekali, aset berbeda → klarifikasi (BTC dan AAPL). Regression gagal pada `a1123c0`.
- **Smoke Production 29 Oktober (turn `56882956` Tesla, `f0869788` BTC) → koreksi:** BTC jatuh ke fallback karena validator menolak "09:30" (jam yang ditanya) dan "81.000" (sumber "$81,000"). Validator kini menerima tanggal/jam permintaan dan candle UTC serta angka sumber yang setara formatnya; angka baru dan angka lain di pesan user tetap ditolak. Hasil beranda/quote (Reuters companies, Yahoo quote, CNN stocks, CoinDesk/The Block) tidak lagi setara dengan artikel kejadian: sintesis hanya atas sumber relevan, sisanya maksimal dua dan berlabel; tanpa sumber relevan tidak memanggil model. Cuplikan dibersihkan dari markup/entity. Semua `page_age` Tesla tanpa zona sempat ditandai "sebelum candle"; kini hanya timestamp berzona. Pemberitahuan fallback menjadi isi ringkasan. Regression offline dari data smoke gagal pada `1435321`. Biaya per alur tidak naik (lebih sedikit sintesis bila hasil tidak relevan).
- **Koreksi review atas `1e0df67`:** `numberKey` menganggap "0.125" sebagai grup ribuan (= 125), sehingga "Bitcoin turun 125 persen" lolos dari sumber "0.125 percent". Kunci baru tanpa float: grup ribuan hanya bila grup pertama 1–3 digit tanpa nol depan; satu pemisah dengan grup tiga digit = ambigu dan hanya cocok dengan bentuk ambigu berdigit sama (81.000 ↔ 81,000; bukan 81 atau 81000). Regression helper + validator gagal pada `1e0df67`.
- **Routing bahasa alami dan zona chart (3 November 2026, Production `44cef06f`→`94ae19b2`, `17f70c30`):** "kenapa terjaid penurunan pada bitcoin di tanggal 29 october jam 20.00 utc?" tidak masuk jalur berita ("penurunan" tidak dikenali, tanggal tanpa tahun, BTCUSD bukan aset) dan tutor menjawab "tidak memiliki akses ke berita" karena aturan 8 tanpa syarat. Koreksi: kata pergerakan tambahan; kejadian spesifik menanyakan field yang kurang (termasuk tahun dan pagi/malam) dengan kelanjutan; tabel pasangan kecil untuk symbol efektif dengan `instrument`; aturan 8 mengikuti flag berita (versi prompt naik). Zona tampilan widget UTC/WIB/WITA/WIT lewat atribut resmi, terpisah dari zona pertanyaan. Regression helper + `runTurn` gagal pada `851b5f6`. Biaya per alur tidak naik; klarifikasi tetap 0 panggilan model.
- **Koreksi review atas `ecf1e66`:** pada kelanjutan, tanggal lama mengalahkan hari/bulan baru ("29 Oktober, UTC" tetap mencari tanggal 28) dan jam tepat lama mengalahkan jam tanpa penanda ("jam 8 UTC" tetap 09:30); klarifikasi jam 12 terbalik. Kini nilai baru menggantikan semua bentuk lama field yang sama (tahun dari permintaan yang sama dipertahankan), dan jam 12 = siang 12:00 / malam 00:00. Widget asli: simbol/timeframe pilihan user bertahan saat zona diganti. Regression helper + `runTurn` berurutan gagal pada `ecf1e66`.
- **Koreksi review atas `ab5f68e`:** "jam 1 UTC" menawarkan "pagi (01:00) atau malam (13:00)" tetapi balasan "malam" menghasilkan 01:00 (jam 1–5). Pilihan kini dibuat dari aturan yang sama dengan pembacaan balasan (`halfDayOptions`/`to24`): dini hari/siang, dini hari/sore, pagi/malam, siang/malam; "jam 1 malam" tetap 01:00. Laporan widget dibatasi: zona berubah dan simbol/timeframe bertahan; besar pergeseran tidak dibuktikan oleh label pada posisi berbeda.
**Koreksi zona chart (4 November 2026).** Widget hanya mengenal zona dalam [daftar TradingView](https://www.tradingview.com/charting-library-docs/latest/ui_elements/timezones); `Asia/Makassar` dan `Asia/Jayapura` tidak terdaftar dan diabaikan tanpa error. WITA memakai `Asia/Singapore` dan WIT `Asia/Tokyo`: terdaftar, offset sama, tanpa DST, dan diuji pada widget asli. Bukti waktu = label crosshair yang digambar widget pada candle dengan OHLC sama, bukan nilai atribut. Klaim sebelumnya ("zona dicek pada widget asli") hanya berlaku untuk UTC→WIB.

**Ketepatan jawaban berita (4 November 2026, `news-s3`).** Temuan Codex pada `81d8d810`: angka divalidasi terhadap gabungan semua sumber, sehingga $79,600 dari sumber 2 lolos dengan rujukan news:1. Validasi kini per section. Karena sintesis hanya melihat cuplikan indeks, penyebab tidak pernah bisa dipastikan; kesimpulan dan batas buktinya didahulukan, dan fakta dipisah dari kemungkinan kaitan. Validator lebih ketat berarti fallback daftar sumber bisa lebih sering; itu dipilih daripada jawaban salah rujukan. Kualitas pada model nyata belum diukur.

**Kegunaan routing berita (4 November 2026, `news-s4`).** Repro Production: "kenapa gold turun tanggan 30 october jam 8 malem wib" meminta aset, balasan "gold xaausd" jatuh ke mentor biasa. Aset kini dibaca lewat satu tabel eksplisit. Keputusan owner mengganti aturan lama "tahun tidak ditebak": tahun berjalan Asia/Jakarta dipakai dengan keterangan terlihat, dan masa depan tidak pernah dicari. Pembanding metadata gambar D-93 (`symbolsCompatible`) sengaja tidak diubah: klaim "gold" vs label "XAUUSD" tetap memicu pilihan user, bukan jawaban salah.

**Hasil dengan waktu belum terverifikasi (4 November 2026, `news-s5`).** Smoke "Berita terbaru silver" hanya menampilkan daftar karena semua `page_age` Brave tanpa zona, dan owner menilai itu belum memenuhi kebutuhan produk. Aturan koreksi `5a2878c` (waktu tanpa zona tidak dirangkum) diganti: sumber seperti itu boleh dirangkum sebagai hasil yang ditemukan, dengan batas yang dinyatakan, tetapi tetap bukan bukti terbit dalam jendela, sebelum candle, atau penyebab. Validator mendapat satu pemeriksaan tambahan untuk klaim kebaruan; yang lain tidak dilonggarkan.

**Penutupan D-94 (5 November 2026).** Owner menerima fungsi berita untuk beta terbatas berdasarkan turn `0c98b158`. Kekurangan penyajian yang tersisa tidak menahan penutupan dan tidak dijawab dengan validator baru.

## D-93 — pembanding metadata konservatif, ringkasan bacaan gambar dan zoom pratinjau (28 Oktober 2026)
- **Audit (SELECT-only Production, tanpa bytes/URL):** kasus Smartin `b8180a71` (ta3-p16): klaim BTC/1H; observer membaca benar `Bitcoin / TetherUS`, `1h`, `Binance`; gambar memang terpotong (sumbu harga/waktu tidak tampak → PARTIAL, keterbatasan gambar asli). Pertanyaan berulang berasal dari **kartu konflik deterministik** (`norm` huruf/angka: BTC ≠ BITCOINTETHERUS), bukan dari tutor; setelah RESOLVE tutor tidak bertanya ulang. `1H` = `1h` hanya kebetulan karena uppercase, yang juga menyamakan `1m` (menit) dengan `1M` (bulan). Kasus owner 27 Okt 03:46–03:54 (minta ulang simbol) dan 21 Okt (EUR/USD) memakai ta3-p15/p12, sebelum aturan D-88; tidak ada bukti pengulangan tutor pada prompt saat ini. Kompresi bukan penyebab (`processImage` auto-orient + PNG lossless).
- **Pembanding (`image-turn.ts`):** simbol sama (pemisah/huruf/prefix exchange diabaikan; peta nama eksplisit kecil Bitcoin/Ethereum/Tether/TetherUS) atau satu sisi hanya aset dasar dari pasangan sisi lain → tanpa pertanyaan. Klaim tetap klaim (`user_claimed`), label tetap belum dikonfirmasi, tidak ada baris resolusi. Tetap konflik: BTC/USD vs BTC/USDT, spot vs `.P`/Perpetual, exchange berbeda bila keduanya tertulis, BTC vs `BTCUSDT` (tidak menebak pemisahan), nama tak dikenal. Timeframe: m/min dan h/H dikonversi ke menit (1h = 60m = 1H); d/w/M dibandingkan apa adanya (1D ≠ 24h); `1m ≠ 1M`, `15M ≠ 15m` (ambigu → ditanya); angka tanpa satuan hanya sama dengan teks identik.
- **UI:** Detail gambar menambah "Terbaca di gambar (belum dikonfirmasi)" dan "Belum diketahui" dari observasi aktif. Tombol pada thumbnail (draft, gambar aktif, pesan) membuka `<dialog>` native: Escape/Tutup, fokus kembali ke thumbnail; tanpa POST, upload ulang atau model. Zoom membantu user memeriksa keterbacaan, bukan kemampuan observer.
- **Tidak diubah:** prompt (ta2-p13/ta3-p18, 0 byte), observer/cache, detail gambar adapter, output cap, model, retry, validator, D-66, budget/ledger/expiry/consent/membership/Auth/kill switch. Kalimat IMAGE_RULE_3 "follow_up … (gambar yang lebih jelas atau symbol/timeframe)" bisa dibaca bertentangan dengan "jangan memintanya lagi"; tidak diubah karena tidak ada kasus nyata pada prompt saat ini.
- **Biaya per alur:** Smartin-like (klaim kompatibel): sebelumnya 2 giliran user (observer 1 → kartu konflik 0 → RESOLVE tutor 1); sekarang 1 giliran (observer 1 + tutor 1). Lanjutan gambar sama: observer 0, tutor 1. Konflik nyata: tidak berubah. Zoom/Detail: 0.
- **Koreksi review Codex atas `f34b3b5`:** kecocokan aset dasar hanya bila quote pasangan polos (huruf/angka, tanpa `.P`/Perpetual/PERP), dua arah; pasangan dibandingkan per bagian base/quote (BTC/USDT ≠ BT/CUSDT), penggabungan teks tidak lagi menjadi bukti, sehingga BTCUSDT vs Bitcoin / TetherUS kini konflik (konservatif). Tanda baca bagian tetap (USDT.P ≠ USDTP). Smartin BTC vs Bitcoin / TetherUS tetap tanpa konflik dan tanpa konfirmasi. Regression unit dua arah + DB gagal pada `f34b3b5`.
- **Keterbatasan:** exchange di label OTHER terpisah (mis. "Binance") tidak dibandingkan; pasangan tanpa pemisah (BTCUSDT) tidak dipecah; gambar terpotong/kabur/multi-panel tetap PARTIAL/klarifikasi. Bukti hanya mock/lokal; belum ada uji model nyata.

## D-92 — merek A/URUM TRADE dan tema Terang / Gelap / Ikuti perangkat (28 Oktober 2026)
- **Koreksi Codex setelah CI `40628795752` gagal pada `49dd2e0`:** topbar mobile memakai dua baris eksplisit (wordmark + akun, lalu navigasi); badge akses/test di baris tersendiri. Tidak bergantung pada lebar font sistem atau mengecilkan avatar menjadi 40 px. Target akun kembali 44×44 px, ukuran wordmark tetap terbaca; desktop tidak berubah.
- Regression mobile diperbarui mengikuti desain dua baris (bukan melonggarkan overflow): kedua tema, 375×560 dan 390×844, Workspace dan Hub, teks navigasi diperlebar, posisi akun/logo, target kontrol ≥44 px, serta menu dalam viewport. Probe browser Linux dengan HTTP mock gagal pada CSS `49dd2e0` (avatar turun 52 px) dan lolos pada CSS baru. Probe sementara tidak di-commit.
- Lokal Codex: lint (1 warning lama), typecheck, unit 629/629, UI HTTP mock 19/19; enam pemeriksaan visual/layout di Chromium Linux (dua tema × tiga viewport) lolos. CI SHA final diperlukan untuk Auth/DB/E2E/build lengkap; Docker tidak tersedia di lingkungan Codex. Tidak ada deploy atau panggilan model.
- **Keputusan owner:** nama produk yang terlihat pengguna menjadi "A/URUM TRADE" (menggantikan D-02 untuk tampilan), dengan palet Racing Green #05513D, Off Black #1A191B dan Ivory #F5F2E9. Identifier teknis (repo, project Vercel, domain, tabel, scope, env), prompt (`compile.ts`, lessons) dan teks historis tidak diubah.
- **Merek:**
  - Wordmark teks `Wordmark` (A/URUM besar + TRADE kecil, nama aksesibel "A/URUM TRADE") di header, login dan halaman Auth.
  - Judul halaman "A/URUM TRADE". Panel mentor berlabel "Mentor".
  - Light: A/URUM hijau, TRADE off black, latar ivory. Dark: wordmark ivory di off black.
- **Tema:**
  - Skrip inline di `<head>` (`app/layout.tsx`) menerapkan `data-theme` sebelum render pertama dan menyimpan pilihan eksplisit di `localStorage` (`aurum.theme`). "Ikuti perangkat" menghapus kunci itu, lalu mengikuti `prefers-color-scheme` dan perubahannya; tab lain ikut lewat event `storage`.
  - React hanya membaca nilai lewat `useSyncExternalStore` (server snapshot "dark"), sehingga tidak ada hydration mismatch.
  - Pilihan Terang / Gelap / Ikuti perangkat ada di menu akun dan ringkas di halaman Auth.
  - Tanpa dependency baru.
- **Token:**
  - Satu set CSS variables per tema. Warna hard-coded (hover, primary, badge peringatan, border pesan user) menjadi token; `--gold` diganti `--accent`.
  - Racing Green di atas off black hanya 1,9:1, sehingga di Dark teks/aksen/focus memakai hijau terang #5FB394 dan tombol utama tetap berlatar Racing Green dengan teks ivory (8,3:1). Teks, muted, error dan tautan ≥4,5:1 di semua permukaan.
- **Chart:**
  - Widget TradingView memakai atribut resmi `theme` (light | dark) pada elemen yang sama. Di widget asli, iframe tidak dimuat ulang (tanpa navigasi frame; latar iframe berubah); draft, gambar dan konteks tetap.
  - Chart historis (lightweight-charts, canvas) memakai warna per tema dan dibuat ulang hanya untuk komponen itu saat tema berubah.
- **Perbaikan kecil yang ikut ditemukan:**
  - Draf pertama mengecilkan wordmark/nav mobile untuk satu baris, tetapi gagal di CI Linux. Diganti susunan dua baris eksplisit seperti koreksi di atas; lebar menu tetap dibatasi ke viewport.
  - Catatan "Contoh chart untuk belajar" (D-87) tanpa padding dan mengambil baris grid `1fr`; kini punya padding dan baris sendiri.
- **Tes:** `e2e/theme.spec.ts` (12):
  - merek;
  - System default dan perubahan perangkat;
  - pilihan tersimpan setelah reload dan navigasi;
  - tema diterapkan tanpa script app (tanpa kilatan) dan tanpa error hydration;
  - Auth;
  - elemen widget tidak dibuat ulang, draft/gambar/konteks/percakapan tetap;
  - kontras WCAG terhitung (dengan komposit latar semi-transparan) untuk teks, muted, tautan, error, tombol utama, chip aksen, nav dan composer di kedua tema;
  - layout dua baris, target kontrol dan menu akun di layar 390×844 dan 375×560, kedua tema, Workspace dan Hub, dengan teks lebih lebar.

  Locator panel di E2E lama mengikuti label "Mentor". Stub TradingView hanya membuktikan atribut diteruskan; tampilan widget asli dicek terpisah (`docs/reviews/d92-screens/real-tv-*.png`).

## D-91 — GET snapshot historis menolak snapshot gambar dengan 404 (28 Oktober 2026)
- **Temuan (uji isolasi dua sesi hosted, 27 Okt):** `GET /api/mentor/snapshots/<id snapshot gambar milik sendiri>` → 500 di kedua akun. `getSnapshot` menyaring owner (dan conversation bila diberikan), lalu selalu menjalankan `HistoricalSnapshot.parse`. Payload gambar (`context.source_type = UPLOADED_IMAGE`, tabel yang sama) gagal di-parse menjadi 500. Jalur yang sama dipakai saat turn mengirim selector `PLATFORM_DATA` berisi ID gambar.
- **Perbaikan minimal:** setelah filter owner/conversation, payload dengan `context.source_type === "UPLOADED_IMAGE"` → `NOT_FOUND` dengan pesan netral yang sama ("Snapshot tidak ditemukan."). Semua payload lain tetap melalui `HistoricalSnapshot.parse`, sehingga snapshot historis yang rusak tetap error (500) dan tidak disembunyikan sebagai 404. Rute gambar (`/conversations/<id>` images, `/attachments/<id>/content`) tidak berubah.
- **Tes:**
  - `tests/db/snapshot-get.test.ts` (Postgres lokal, snapshot gambar dari turn gambar nyata dengan provider tes): historis sendiri terbuka; gambar sendiri NOT_FOUND; akun lain/ID acak/ID tidak valid NOT_FOUND netral; selector turn berisi ID gambar NOT_FOUND; gambar tetap terbaca lewat percakapan dan content.
  - `tests/unit/snapshot-get.test.ts` (stub, karena `mentor_snapshots` immutable): payload historis rusak, tanpa context atau null tetap ZodError.
  - E2E D-91 lewat HTTP: 200/404, panjang body akun lain sama dengan ID acak, content gambar 200.
  - 3 tes unit/DB + E2E gagal pada kode lama; tes penjaga lolos di kedua versi.

## D-90 — desain soal Practice: penerapan, bukan mengulang pengantar (27 Oktober 2026)
- **Dasar (UAT pengguna dengan akun Smartin, dicocokkan read-only):** percakapan `fae29d65`, prompt `ta2-p12`. Tombol dan penilaian bekerja: Practice → bantuan "aku gatau turun mungkin" (HELP_WITH_PENDING, soal tetap) → "support" dinilai INCORRECT dengan alasan dan contoh jawaban → COMPLETE → "Latihan berikutnya" menjadi satu turn PRACTICE baru. Kebocoran yang masih terjadi:
  - Soal lanjutan: LEARNING_NOTE menulis "lebih tepat dipahami sebagai zona atau area, bukan satu angka", lalu follow_up bertanya "satu angka pasti atau sebagai area?".
  - Bantuan memberi aturan "resistance biasanya menghambat harga yang sedang naik" plus "harga mendekati area itu lalu berbalik turun", yang bersama situasi soal langsung menghasilkan jawaban.
- **Akar masalah (prompt):** aturan D-89 masih mengizinkan pengantar menjelaskan konsep. Prinsip yang menjadi jawaban ikut ditulis dan soal menjadi pilihan biner yang jawabannya tersurat. Aturan bantuan hanya melarang menyebut jawaban, tidak melarang aturan yang memetakan situasi ke jawaban.
- **Perubahan (`ta2-p13` / `ta3-p18`):**
  - `DESAIN SOAL` untuk start Practice dan kedua kelanjutan, teks dan gambar: soal menguji penerapan pada situasi baru; prinsip jawaban tidak ditulis di pengantar, skenario maupun follow_up; contoh salah yang teramati disertakan; bentuk tugas yang baik (menilai/memilih langkah analisis, apa yang perlu diperiksa, membandingkan dua kemungkinan dengan alasan, menemukan kekeliruan); hindari pilihan biner yang dapat disalin; periksa dan hapus kalimat yang menjawab follow_up.
  - "Latihan berikutnya": aspek baru tidak dijelaskan lalu ditanyakan kembali.
  - Bantuan Practice: tunjuk bagian situasi atau ajukan pertanyaan pemandu, tanpa definisi/aturan yang langsung menghasilkan jawaban.
  - Alur tombol, UI, kontrak intent/state dan validator tidak berubah.
- **Tes:** 8 tes baru di `tests/unit/practice-check.test.ts` (prompt lengkap tiap pintu Practice, teks dan gambar; bantuan beserta kontrak HELP_WITH_PENDING; tidak bocor ke Check/Guide/Tanya); 7 gagal pada ta2-p12. E2E alur tombol D-89 tetap 4/4. Ini bukti instruksi, bukan bukti bahwa model nyata berhenti membocorkan jawaban.

## D-89 — kualitas Practice, kelanjutan latihan, Check terstruktur, pengecualian upload (27 Oktober 2026)
- **Dasar (laporan dan screenshot pengguna, bukan uji yang dijalankan sendiri):** tes Check, Practice dan gambar dilakukan owner dengan akun Smartin. Dicocokkan read-only di Production: percakapan `b8180a71`, 9 turn sejak 08:30 UTC 27 Okt, semuanya `owner_id` Smartin (owner 0). Rinciannya:
  - Check kosong (deterministik) → jawaban "BTC pasti naik…" dinilai INCORRECT; feedback benar, tetapi satu paragraf panjang dan follow_up menanyakan kondisi pembatalan yang baru dijelaskan.
  - Practice start: skenario sudah menulis "bisa menjadi tanda support gagal bertahan", padahal itu jawaban soal. Pesan "Latihan support dan resistance untuk pemula" menjadi HELP_WITH_PENDING (state tetap) dan kembali menyebut jawabannya.
  - Jawaban "tidak karena keliatan ga aja" dinilai INCORRECT dengan alasan dan contoh jawaban; state PRACTICE/COMPLETE tanpa jalur lanjut.
  - Gambar: "BTC" vs label "Bitcoin / TetherUS" memicu konflik metadata palsu (`detectConflicts` hanya normalisasi huruf/angka), lalu RESOLVE dan jawaban penyebab yang memisahkan observasi, dugaan dan verifikasi.
  - Prompt `ta2-p11` (teks) / `ta3-p16` (gambar). Ledger: 12 HTTP / 6 generation (5 Luna, 1 Sol observer) / USD0,1564265, sama dengan selisih state 102→114 / 51→57 / USD1,2832882→1,4397147.
  - **Respons AI nyata akun Smartin terverifikasi hosted** (Check, Practice, gambar). Isolasi akses dua sesi dan kill switch tetap terbuka.
- **A. Practice (`ta2-p12`/`ta3-p17`):** skenario hanya menyajikan situasi; kesimpulan/konsekuensi yang diuji tidak ditulis di sections maupun follow_up. Bantuan sebelum menjawab (HELP_WITH_PENDING, tanpa assessment) memberi petunjuk tanpa jawaban dan mengulang soal yang sama. Penilaian tetap pada makna dan alasan dengan contoh jawaban; satu latihan selesai setelah dinilai (backend tetap mewajibkan follow_up null).
- **B. Label dan kelanjutan:** kartu pertanyaan memakai "Soal latihan" (Practice), "Analisis untuk diperiksa" (Check) dan "Langkah N" (Guide); klarifikasi tetap "Klarifikasi sebelum …". Setelah PRACTICE/COMPLETE tampil "Coba soal serupa" dan "Latihan berikutnya". Tidak ada kontrak baru: setiap klik adalah satu turn PRACTICE biasa melalui `post()` (guard busy, konteks/binding aktif, `client_turn_id` baru, reservasi, idempotency, repair). Label dikirim sebagai pesan (`PRACTICE_NEXT` di kontrak bersama, tanpa membawa prompt ke client). Aturan prompt `PILIHAN LATIHAN` hanya dipasang untuk pesan persis itu pada state PRACTICE/COMPLETE: soal serupa = konsep dan tingkat sama dengan skenario baru; latihan berikutnya = aspek lain dari topik yang sama, tanpa menaikkan kesulitan atau mengklaim penguasaan. Tombol tidak muncul setelah feedback Check atau di tengah Guide.
- **C. Check:** saat menilai, FEEDBACK ditulis sebagai section berlabel 'Yang tepat:', 'Yang perlu diperbaiki:', 'Contoh perbaikan:' (hanya yang relevan; tanpa pujian paksa); poin boleh berupa baris "- "; follow_up hanya bila informasi penting masih diperlukan. Renderer `SectionText` mengubah label menjadi judul, baris menjadi paragraf dan "- " menjadi daftar (teks biasa tidak berubah). Koreksi D-88 (intent per state, balasan klarifikasi Check, suspended Guide, prioritas Jelaskan saja) tetap.
- **D. Upload:** `.vercelignore` + `.claude`, `supabase/.temp`. Diverifikasi dengan packager Vercel CLI 65.4.0 (`buildFileTree`, tanpa jaringan): 164 → 153 file (2 di `.claude`, 9 di `supabase/.temp`); env, docs, tests, e2e, scratch, data privat tetap dikecualikan; source, `package*.json`, `next.config.ts`, migrations, approval, fixture runtime dan `lessons.json` tetap ikut.
- **Tes:** `tests/unit/practice-check.test.ts` (14; 9 gagal pada HEAD sebelum perubahan, 5 kontrak state/validator/history/preferensi lolos di kedua versi) dan 4 E2E D-89 (semua gagal pada source lama). Provider tes memodelkan output terstruktur dan mengikuti aturan PILIHAN LATIHAN dari prompt hasil compile. Semua itu mock: belum terbukti bahwa model nyata berhenti membocorkan jawaban.
- **Diusulkan, tidak dibangun:** konflik metadata yang menganggap nama aset setara (BTC ≈ Bitcoin / TetherUS) memerlukan aturan kesetaraan simbol tersendiri.

## D-88 — audit kualitas mode dan alur upload (27 Oktober 2026)
- **Sumber bukti (read-only):** percakapan Tesla tidak ditemukan di Production, Preview maupun DB lokal (turn, envelope dan observasi gambar). Kasus sejenis di Production: `71b785a7` (screenshot BTC turun, "kenapa… turun", lalu "jam 2 tanggal 24 oct 2026", gambar kedua "turun bgt jam 00:00 sampai 01:00") dan `ba42a2e8` (Check → "analisa btc" → dua kali Jelaskan saja → Guide). Practice: tidak ada turn di cloud dan tidak ada kasus eval, jadi belum pernah diuji pada model nyata.
- **Temuan dan akar masalah:**
  1. *Prompt:* rule 3 gambar menyatakan symbol/timeframe/waktu tidak diketahui kecuali metadata atau label terkonfirmasi. Aset atau jam yang ditulis user di pesan diperlakukan seolah tidak ada, sehingga jawaban berbunyi "aset… belum dapat dipastikan" walau user menulis "bitcoin", dan mentor bertanya ulang soal waktu.
  2. *Prompt:* aturan `observer_needs_clarification` mewajibkan satu pertanyaan klarifikasi di setiap giliran pada gambar itu, karena flag tersimpan di observasi yang di-cache, termasuk setelah user menjawab.
  3. *Prompt:* aturan label sumbu mengizinkan permintaan screenshot lagi untuk pertanyaan bertema waktu; pada pertanyaan penyebab, permintaan itu tidak membantu dan berulang.
  4. *Prompt:* tidak ada aturan bahwa mentor tanpa akses berita/sumber eksternal. Rule 6 bahkan menyebut "berita terkini" OUT_OF_SCOPE. Jawaban hanya "perlu diverifikasi dengan konteks tambahan", tanpa memisahkan observasi, dugaan dan penyebab terverifikasi.
  5. *Bug aplikasi:* "Jelaskan saja" (EXPLAIN_DIRECTLY) saat ada pertanyaan menunggu masih boleh `NEEDS_CLARIFICATION`; state tetap dan jawaban tertahan (ba42a2e8: dua kali hanya "belum ada data").
  6. *Prompt:* aturan Check dan Practice masing-masing satu kalimat; tidak ada struktur klaim–bukti–kesimpulan–koreksi, tidak ada perbedaan cek logika vs verifikasi chart, soal Practice tidak wajib mandiri, dan penilaian Practice tanpa contoh jawaban yang lebih baik.
  7. *Prompt:* tanpa chart, Guide memberi pertanyaan "pada chart BTC yang kamu lihat…" yang tidak bisa dijawab dari teks.
  8. *Teks aplikasi:* Explain Chart tanpa chart tidak menyebut unggah screenshot dan tidak menyatakan widget tidak dibaca.
- **Keterbatasan pembacaan gambar (bukan bug):** gambar BTC terpotong di header; observer tidak membaca symbol/timeframe/label sumbu harga (`PARTIAL`). Gambar kedua terbaca "Vol · BTC" dan label waktu crosshair; D-66 tetap melarang angka pada gambar yang bukan fixture tinjauan, jadi tutor menyebut waktu secara kualitatif. Label waktu tidak dapat dikonfirmasi user (hanya harga/symbol/timeframe), sesuai kontrak TA3.
- **Keterbatasan sumber (bukan bug):** produk tidak punya integrasi berita atau data eksternal; penyebab pergerakan tidak dapat diverifikasi dari chart saja.
- **Diperiksa tanpa perubahan:** pipeline upload → attachment SENT → snapshot → observer (cache per gambar/versi) → konflik metadata → prompt tutor → validasi → render; label dan klaim UI diteruskan. Tanya, Guide (PARTIAL/INCORRECT tidak maju, HELP_WITH_PENDING), level Beginner/Intermediate/Expert dan Custom Rules (instruksi tambahan tetap data tak tepercaya, penolakan invariant deterministik).
- **Perubahan (`ta2-p11` / `ta3-p16`):**
  - rule 8: tanpa akses berita/kalender/on-chain/live/sumber eksternal dan tanpa melihat widget TradingView; pertanyaan penyebab tetap dalam cakupan dengan pemisahan (a) observasi, (b) dugaan belum terverifikasi, (c) penyebab tidak dapat dipastikan; tanpa mengarang berita atau angka. Rule 6: "berita umum di luar pasar".
  - gambar: info dari pesan/history = klaim user yang dipakai dan tidak diminta lagi; bedakan waktu yang user sebut, label waktu pada gambar (zona platform) dan waktu upload; tanya hanya bagian yang hilang dan diperlukan, atau bila bertentangan dengan label. Klarifikasi observer tidak diulang setelah dijawab; tanpa permintaan screenshot untuk pertanyaan penyebab.
  - Check: `PEMERIKSAAN ANALISIS` (klaim, bukti, kesimpulan, yang tepat, yang keliru/kurang, koreksi; cek logika vs chart; non-analisis → HELP_WITH_PENDING dengan contoh), untuk tombol Check dan balasan atas pertanyaan Check.
  - Practice: soal mandiri dengan skenario contoh dan tugas jelas; penilaian jawaban dengan alasan dan satu contoh jawaban lebih baik.
  - Jelaskan saja: tanpa bertanya balik; pertanyaan yang butuh analisis user dijawab dengan contoh berlabel. Backend: saat ada pertanyaan menunggu hanya `NEW_QUESTION`/`OUT_OF_SCOPE`.
  - Guide/umum: tanpa chart, tidak ada pertanyaan yang hanya bisa dijawab dengan mengamati chart user.
  - Explain Chart tanpa chart: "Mentor tidak membaca widget TradingView; unggah screenshot chart, buka “Contoh chart untuk belajar”…".
- **Tes:** `tests/unit/mode-audit.test.ts` (11): 10 tes semula gagal semuanya pada kode sebelum perubahan; tes Explain Chart ditambahkan bersama perubahan teksnya. Prompt dan state machine saja; mock/provider tes bukan bukti perilaku model nyata.
- **Koreksi review Codex atas c6c453a (HOLD):**
  - (1) Instruksi bantuan Check kini menyebut intent yang diterima kontrak pada state itu. Untuk balasan ASK atas pertanyaan Check yang menunggu: `HELP_WITH_PENDING`. Untuk tombol Check dan balasan atas klarifikasi Check (effectiveAction CHECK_ANALYSIS, yang hanya menerima ANSWER_TO_PENDING/OUT_OF_SCOPE/NEEDS_CLARIFICATION): `NEEDS_CLARIFICATION`, sehingga backend menyimpan klarifikasi Check step 0 tanpa assessment dan Guide yang tertunda tetap suspended. Validator dan `allowedIntents` tidak diubah.
  - (2) Instruksi klarifikasi observer gambar hanya dipasang bila `NEEDS_CLARIFICATION` diizinkan. Bila tidak (mis. Jelaskan saja saat ada pertanyaan menunggu): jawab bagian yang didukung pembacaan dengan batas bukti di uncertainties, tanpa mengarang pengamatan, tanpa menganalisis/menggabungkan panel ambigu, follow_up null.
  - Regression: 6 tes intent/transisi (Check eksplisit dengan permintaan bantuan, ASK setelah klarifikasi Check, balasan atas Check yang menunggu, Jelaskan saja gambar needs_clarification beserta validator gambar, kontrol ASK tanpa pending). 5 tes gagal pada c6c453a; tes validator/state lainnya lolos di kedua versi (kontrak tidak dilonggarkan).
- **Koreksi review Codex atas 5b0f761 (HOLD):** `CLARIFICATION_REPLY_RULE` bersama memerintahkan "mulai MODE SAAT INI … NEW_QUESTION" juga untuk balasan atas klarifikasi Check, padahal kontrak Check menolak NEW_QUESTION. Aturan dipisah per mode. Guide/Practice tetap memakai aturan bersama (NEW_QUESTION diterima kontraknya). Check memakai `BALASAN KLARIFIKASI CHECK`: analisis dinilai sebagai ANSWER_TO_PENDING dengan assessment, sedangkan permintaan bantuan memakai NEEDS_CLARIFICATION tanpa assessment; Guide yang tertunda tetap suspended. Validator dan `allowedIntents` tidak berubah. Regression pada prompt lengkap teks dan gambar (analisis nyata dan permintaan bantuan), transisi teks dan validator gambar, serta kontrol Guide/Practice; 2 tes prompt gagal pada 5b0f761.
- **Usulan (tidak dibangun):** sumber berita/kalender ekonomi sebagai tool terpisah dengan sitasi, zona waktu eksplisit dan label "terverifikasi dari sumber X"; konfirmasi label waktu oleh user; kasus eval Practice/Check.

## D-87 — revisi UI widget dan teks pengguna (27 Oktober 2026)
- **Simbol/timeframe native:** pembatas empat simbol dan dua select luar dihapus (bisa usang setelah pengguna mengganti instrumen di widget). Widget memakai pencarian simbol dan pemilih interval miliknya sendiri lewat atribut `allow-symbol-change`; di modul saat ini properti `allowSymbolChange` (boolean, default false) dipetakan ke `allow_symbol_change`. Tanpa katalog simbol atau integrasi data baru. Nilai awal tetap BTCUSDT 1h; elemen tidak pernah dibuat ulang.
- **Lifecycle, koreksi dari widget nyata:** modul mengirim `tv-widget-ready` hanya sekali per elemen (`#i` tidak direset; terbukti di widget nyata: ganti ke XAU/1D atau ETH tidak memicu ready lagi), sedangkan `tv-widget-error` bisa muncul kapan saja. Asumsi D-86 bahwa "ready berikutnya memulihkan" hanya berlaku untuk ready pertama yang terlambat. Error sebelum ready/timeout → pesan gagal; error setelah ready → catatan "Data instrumen ini tidak tersedia… Pilih simbol lain lewat pencarian di widget" yang bisa ditutup, karena widget menampilkan layar "This symbol doesn't exist / Change symbol" sendiri tanpa sinyal pemulihan. Stub E2E dikoreksi: ready paling banyak sekali, `__tvEmit` untuk ready pertama yang terlambat atau error dari pencarian widget.
- **Teks:** "Muat chart historis" → "Contoh chart untuk belajar" dengan catatan "Data lama yang tetap, bukan live. Mentor bisa membahas contoh ini langsung tanpa screenshot." Label internal "Pin & Compare · belum tersedia (TA4)" dihapus dari tampilan.
- **Auth:** pada 429, form email/password membaca `Retry-After` dan menampilkan "Coba lagi dalam N detik/menit" (dibulatkan ke atas). Batas server tidak berubah; tidak ada kirim ulang otomatis.
- **Bukti:** widget nyata di Chromium lokal tanpa stub, desktop 1440×900 dan mobile 390×844 (`docs/reviews/d86-screens/09–13`): pencarian XAUUSD → Gold Spot, interval 1D, pencarian tanpa hasil "No symbols match your criteria", elemen sama, draft teks + gambar + konteks tetap. Instrumen tanpa data diuji dengan mengisi atribut `symbol` tak dikenal langsung (pencarian hanya menampilkan simbol yang ada): modul asli mengirim `tv-widget-error` `no-data`, catatan tampil, ganti ke ETHUSDT lewat pencarian widget memulihkan chart tanpa event, catatan ditutup manual. Screenshot 01–08 menunjukkan versi D-86 sebelumnya (dengan select luar). E2E memakai stub dan bukan bukti widget nyata.

## D-86 — widget TradingView resmi untuk tampilan saja (26 Oktober 2026)
- **Keputusan owner:** widget gratis resmi hanya untuk melihat chart. AI menganalisis screenshot yang diunggah lewat alur gambar yang ada; tidak ada candle, indikator, DOM atau screenshot otomatis dari widget. Chart historis tetap contoh belajar terpisah.
- **Embed:** web component resmi yang dirender halaman dokumentasi widget TradingView (Okt 2026): modul `https://widgets.tradingview-widget.com/w/en/tv-advanced-chart.js` dan elemen `<tv-advanced-chart>`. Kode embed di halaman docs kini hanya bisa disalin setelah sign-up; tidak ada akun yang dibuat. Branding/atribusi TradingView tetap dari widget.
- **Implementasi:** `TradingViewChart` (memo, state sendiri). Pilihan simbol BTC/USDT, ETH/USDT, XAU/USD, EUR/USD dan timeframe 15m/1j/4j/1D/1W mengubah atribut pada elemen yang sama. Mengetik tidak membuat ulang widget. Gagal muat (script/timeout 15 s) tampil sebagai pesan dan tidak menghalangi chat/upload. Tab "Chart TradingView" (default, dengan catatan "Untuk dibahas dengan mentor, unggah screenshot chart.") dan "Muat chart historis" (contoh berlabel, satu-satunya chart yang bisa menjadi konteks mentor). Widget tetap ter-mount saat contoh historis dibuka.
- **CSP:** app sebelumnya tanpa CSP; kini hanya `frame-src https://www.tradingview-widget.com` (origin iframe yang teramati pada widget nyata), tanpa wildcard dan tanpa `script-src`.
- **Lifecycle (review Codex atas fcb6b26):** elemen terdaftar (`whenDefined`) belum berarti chart siap. Status kini hanya dari event resmi `tv-widget-ready` / `tv-widget-error` (bubbling, composed; terbukti ada di chunk modul resmi dan diterima listener pada widget nyata ±1,8–2,2 s setelah load, `08-lifecycle-ready.png`). Listener dipasang (`useLayoutEffect` pada wrapper) sebelum modul dimuat dan dilepas saat unmount; hanya nama event yang dipakai, data chart tidak dibaca. Tanpa event dalam 15 s → pesan gagal; error setelah ready juga tampil; elemen tidak di-unmount saat gagal, jadi ready berikutnya memulihkan. Regression stub-lifecycle: terdaftar-belum-ready → timeout, ready, error setelah ready, modul tak pernah selesai. Ketiganya gagal pada komponen fcb6b26 (error setelah ready: pesan tidak pernah muncul). Satu run lokal dingin pertama belum ready dalam 20 s; penyebabnya tidak diperiksa (dugaan cold start, belum terbukti).
- **Tes Auth (fcb6b26):** trace CI 40279156545 membuktikan tautan verifikasi dibuka sebelum respons signup selesai; penyebab internal `otp_expired` belum dibuktikan. Tes kini menunggu request selesai sebelum membaca email; kode Auth tidak diubah.
- **Tes:** E2E memakai stub untuk origin TradingView (`e2e/fixtures.ts`); itu bukan bukti widget nyata. Widget nyata diverifikasi di browser: render BTC 1h, ganti ke XAU 1D pada elemen yang sama, draft dan konteks tetap, CSP tanpa pelanggaran (`docs/reviews/d86-screens/`).

## D-85 — beta dua akun dengan satu anggaran Production (24 Oktober 2026)
- **Keputusan owner:** owner dan supervisor `smartinadvisorsistem@gmail.com` mendapat AI gratis, dibiayai owner, berbagi anggaran Production USD5 / 250 HTTP / 125 generation yang sudah ada, termasuk seluruh pemakaian sebelumnya. Pembatas smoke 40/60/80 HTTP/USD1 dihapus; rencana 86 HTTP/USD1,20 digantikan, tidak diimplementasikan. Aktivasi, expiry, ledger, rate limit, kill switch dan consent tetap. Chat, gambar, preferensi dan Custom Rules per akun.
- **Implementasi (migration additive `20261024000001_production_two_accounts.sql`):**
  - `production_member_ids` pada scope yang sama dan tabel `mentor_production_consents` per akun; consent owner yang lama disalin sebagai catatan owner sendiri;
  - `mentor_production_state(p)` menjumlahkan semua request OWNER-PRODUCTION, tetapi akses dan consent milik pemanggil;
  - overload reserve smoke dihapus, reserve baru hanya memeriksa total (runner `production`); RPC `mentor_production_consent` untuk akun itu saja.
- **Runtime:** anggota = `MENTOR_PRODUCTION_OWNER_ID` ditambah `MENTOR_PRODUCTION_MEMBER_IDS` (maks. satu UUID). Daftar yang tidak valid menutup target. DB juga harus mencantumkan anggota; bila tidak cocok, akses ditolak. Akun ketiga ditolak sebelum DB/provider.
- **Approval** (`production_members: 2`, tanpa field smoke) dan teks UI menyebut batas bersama yang berhenti saat salah satu batas habis, walau saldo provider masih ada.
- **Kompatibilitas rilis (review Codex atas 726c9a0):** deployment aktif 572d93d memanggil reserve 16-argumen dan mensyaratkan `phase ∈ {smoke, owner}`.
  - Signature lama tetap ada sebagai wrapper yang mendelegasikan ke kebijakan total-only yang sama; `p_phase` dan angka smoke diabaikan, jadi smoke tidak hidup lagi saat rollout maupun rollback.
  - State mengembalikan `phase: 'owner'`, sehingga client lama tidak menerapkan sub-cap smoke.
  - EXECUTE kedua signature dicabut eksplisit dari `anon`/`authenticated`; nama overload tanpa signature akan ambigu.
  - Migration aman dijalankan ulang (`if not exists` / `create or replace`).
- **Urutan rilis:**
  1. apply migration (deployment lama tetap jalan);
  2. `vercel deploy --prod --skip-domain` (staged, canonical tetap di deployment lama);
  3. verifikasi target/env/build/trace/audit dan halaman read-only di URL staged (POST dari URL staged ditolak guard origin, sesuai desain);
  4. alias canonical ke deployment baru;
  5. verifikasi canonical.
- **Rollback:** alias canonical kembali ke `dpl_39j6deKg36LsGaUoN4F3JjJd1EbZ` (572d93d). DB tidak di-rollback karena additive dan kompatibel.
- **Onboarding supervisor terpisah dari rilis kode:** SMTP bawaan Supabase (`smtp_host` null) hanya mengirim ke anggota tim organisasi, dengan batas 2 email/jam. Supervisor **tidak** diberi akses organisasi sebagai jalan pintas. Tidak ada undangan sebelum instruksi owner.

> **D-84 CI PASS, 22 Oktober 2026 — belum deploy.** Source aplikasi `572d93d47302e9261233d61b658a9a4fb8725404` lolos [CI39813787550](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39813787550): lint/typecheck,574 unit,100 DB,19 UI mock,upload3/3,E2E63/63,build,enam trace,audit secret2 nilai/1196 file nihil. Alasan biaya gambar, pesan pembatasan parsial dan identitas Production/Preview telah dikunci tes. Regression server FAIL pada bd7c203/PASS baru; tes off/on baru memakai mock, bukan bukti hosted. Login SSO Vercel masih menghalangi browser pengujian; permintaan login aman tidak selesai, scope belum ditoggle. Tidak ada panggilan model, perubahan budget/ledger/approval/expiry/Auth/env/migration, merge atau deploy. Langkah tersisa: login pada sesi browser pengujian untuk drill hosted tanpa AI; rilis perbaikan kode harus dibedakan dari penerimaan seluruh Production.

> **D-84 — alasan pembatasan AI, 22 Oktober 2026 (belum deploy).** Server membedakan kekurangan biaya dari batas request/model; penolakan biaya IMAGE menyebut analisis gambar baru. UI menampilkan alasan saat sebagian alur masih tersedia, memakai alasan server pada tombol upload, menjelaskan bahwa semua batas kuota berlaku bersamaan, dan tidak menyebut pembatasan Production chart sebagai Preview. Tidak mengubah izin, hitungan/reservasi, model, prompt, budget, ledger atau schema. Regression alasan gambar gagal pada source bd7c203; suite permit22 PASS dan lint berkas berubah PASS lokal. UI baru menguji pembatasan gambar parsial dan pesan chart Production; full CI diperlukan. Browser hosted berhenti di login SSO Vercel sebelum app; scope belum ditoggle, hosted kill-switch drill belum dijalankan. Tidak ada panggilan model.

> **D-83 — koreksi interpretasi mobile, 22 Oktober 2026.** D-82 salah mengartikan permintaan owner sebagai seluruh history memanjangkan halaman. Maksudnya dua kartu terpisah: halaman scroll antara chart dan mentor, riwayat scroll di dalam kartu mentor. Implementasi: canvas chart clamp320–480 px, viewport percakapan clamp360–600 px, font17 px/line-height1.65, composer di bawah viewport dalam kartu, padding/jarak/border terpisah. Layar pendek, fokus input dan panel Mode tidak lagi menyembunyikan chart; toggle manual dan konteks tetap berlaku. Scroll history tidak menggeser halaman; membaca pesan lama tidak dipaksa ke terbaru oleh polling, sedangkan Kirim mengikuti pesan terbaru. Tes UI membandingkan2/12 pesan (tinggi halaman tetap), wheel di dalam/luar chat dan Home/End mencapai pesan pertama/terakhir. [CI source b0c7c5d](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39806584967) PASS:572 unit/100 DB/17 UI/upload3/3/E2E63/63/lint/typecheck/build/audit. Screenshot375×560/390×844 ditinjau; exact-source Production/canonical/SSO terverifikasi. Tidak ada panggilan model atau perubahan prompt, budget/ledger, Auth/env/migration. Safari fisik revisi ini belum diuji.

> **D-82 — mobile reading, 22 Oktober 2026.** Owner meminta jawaban mudah dibaca dan mengizinkan halaman memanjang. Kontrak M3 satu viewport/overflow≤120 px diganti: percakapan mobile mengikuti tinggi isi tanpa scroll internal/clipping; font jawaban dan soal17 px/line-height1.65, paragraf berjarak, chart utuh200 px dan kontrol membungkus, input di akhir halaman dengan safe-area padding. Setelah Kirim, buka awal jawaban; polling/reload tidak menarik pembaca dari riwayat lama. Kuota tersedia diringkas dengan details; consent/error tetap terlihat dan tautan gambar uji Preview tetap langsung terjangkau. Desktop mempertahankan scroll panel. Regression satu-viewport disesuaikan ke keterjangkauan lewat scroll, termasuk reload gambar; larangan overflow horizontal dipertahankan dan tabel candle diperbaiki. [CI source 5b9641d](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39720075309) PASS:572 unit/100 DB/17 UI/3 upload/63 E2E/build/audit. Exact-source Production dirilis; screenshot mock ditinjau. Tidak mengubah prompt/model, state machine, budget/ledger, Auth/env atau migration. Safari fisik masih perlu pengecekan owner.

## D-81 — alokasi satu skenario Guide yang utuh (22 Oktober 2026)
Owner meminta menyiapkan dan menerapkan alokasi request agar dapat langsung menguji. Smoke HTTP60→80; biaya smoke tetapUSD1 dan totalUSD5/250 HTTP/125 generation tetap. Fase, ledger, owner, consent, aktivasi dan expiry tidak diubah/reset.
Skenario teks maksimal5 respons model: mulai/pilih topik, bantuan, jawaban belum tepat, lalu jawaban tepat; Guide start tambahan dihitung bila perlu. Setiap respons normal2 HTTP, worst-case4 HTTP/2 generation/USD0.0528 pada profil existing. Jadi maksimal20 HTTP/10 generation/USD0.264; pra-cek ledger read-only membuktikan ruang biaya cukup. Tidak memakai gambar/observer untuk skenario ini.
Approval/schema dan migration additive menyamakan ceiling80. SQL regression gagal di ceiling60 (INVALID saat meminta80), suite PGlite16 PASS setelah migration. Tidak ada pemanggilan model untuk debugging; SDK/DB/UI/E2E/build diverifikasi lewat CI sebelum canonical berpindah. Panduan operator ada di WORK-NEXT. Penerimaan kualitas Guide menunggu hasil owner, bukan hasil tes simulasi.

## D-80 — Tingkat materi dan Guide yang ramah pemula (22 Oktober 2026)
- Owner meminta penjelasan/pertanyaan lebih jelas untuk pemula, serta penyesuaian Beginner/Intermediate/Expert dan Custom Rules.
- Pilihan tingkat materi opsional dan terpisah dari explanation_style. learning_level=beginner/intermediate/expert; revisi lama tanpa field tetap valid dan mendapat dukungan beginner tanpa ditulis ulang. Default baru beginner. Ini titik awal kedalaman, bukan sertifikasi atau kenaikan level otomatis.
- Guide mengajar satu konsep/hubungan per langkah, menjelaskan istilah dan contoh sebelum menguji. Pertanyaan menyebut objek, pembanding dan satu tujuan. Saat bingung atau belum tepat, gunakan petunjuk/contoh lebih sederhana untuk tujuan yang sama; kontrak HELP_WITH_PENDING dan penilaian D-79 tetap.
- Instruksi tambahan tetap data tidak tepercaya, hanya gaya/permintaan pendidikan yang aman. Kebijakan bukti chart/gambar dan batas produk tetap lebih tinggi. Tidak menambah engine kurikulum, soal tetap, model call, migration, budget atau ledger.
- Prompt teks/chart ta2-p10, tutor gambar ta3-p15; response schema tetap3, preference schema1 mendapat field opsional backward-compatible. Rollback ke kode sebelum field ini: preferensi tersimpan dengan learning_level harus ditangani oleh rilis yang memahami field tersebut saat disimpan ulang.
- Bukti offline: enam kasus unit baru gagal pada kode lama dan PASS pada kode baru. Tambah UI save/reload tiga level dan Custom Rules; CI penuh wajib sebelum rilis. Ini membuktikan wiring/kontrak, bukan mutu semantik model nyata. Review kualitas mengikuti paket D-80.

## D-79 — Guide tetap di langkah saat user bingung atau jawaban belum tepat (22 Oktober 2026, offline)
- **Bukti (read-only, Production `3764127a`, ta2-p8):** saat langkah 1 Guide menunggu, "bagaimana menilai struktur sy blm paham" dan "aku masih bingung" menjadi `NEW_QUESTION`: mode QUESTION, Guide tersuspend, dan pertanyaan petunjuknya tidak bisa dinilai.
- **Akar masalah:** untuk `ASK` saat soal menunggu, kontrak hanya menawarkan jawaban yang dinilai (assessment wajib), `NEW_QUESTION` (keluar dari pelajaran) atau `NEEDS_CLARIFICATION` (pesan ambigu). Tidak ada intent "minta bantuan atas soal aktif". Selain itu `applyDraft` menaikkan langkah setelah jawaban apa pun, termasuk PARTIAL/INCORRECT.
- **Keputusan:**
  - intent baru `HELP_WITH_PENDING`, hanya saat soal menunggu: mode dan langkah sama, tanpa assessment, tepat satu pertanyaan (soal yang sama atau versi lebih sederhana) yang menjadi soal aktif, binding dan Guide yang tersuspend tetap;
  - Guide PARTIAL/INCORRECT tetap di langkah yang sama dengan satu pertanyaan pelengkap; tanpa pertanyaan ditolak;
  - hanya CORRECT yang maju atau menyelesaikan;
  - topik baru (`NEW_QUESTION`) dan pilihan mode eksplisit tidak berubah.
- **Versi:** ta2-p9 / ta3-p14; `RESPONSE_SCHEMA_VERSION` 3 (enum draft berubah; hanya dipakai untuk pencocokan retry).
- **Mock:** provider simulasi kini menandai jawaban Guide yang maju sebagai CORRECT ("Feedback simulasi" tetap).
- **Batas:** bukti offline dengan draf mock. Kepatuhan model nyata belum diuji; tidak ada deploy atau call model.

## D-78 — owner menambah alokasi smoke HTTP, tanpa menambah jatah total (21 Oktober 2026)
Owner menyetujui tambahan20 HTTP untuk menyelesaikan Guide, lalu meminta penerapan sekarang: batas smoke40→60 HTTP, biaya smoke tetapUSD1 di dalam totalUSD5/250 HTTP/125 generation. Tetap fase smoke; ledger, owner, consent, aktivasi21 Okt11:22:37.268472Z dan expiry4 Nov11:22:37.268472Z tidak diubah/reset. Approval/schema dan RPC dibatasi60; migration additive hanya mengganti ceiling parameter smoke, tetap invoker/search_path kosong dan privilege existing. Bukan perubahan prompt/model atau penerimaan Guide. Regression SQL gagal pada ceiling lama (INVALID untuk60); suite SQL baru16 PASS. Checks CI penuh dan deployment exact source wajib sebelum owner melanjutkan uji. Snapshot terakhir38 HTTP/19 generation/USD0.4857825 committed: alokasi baru menyisakan22 HTTP, tetapi preflight TEXT/CHART tetap perlu ruang4 HTTP; fase owner tidak dipakai untuk melewati smoke.

## D-77 — kesinambungan Guide dan tawaran mode Tanya (21 Oktober 2026, offline)
- **Bukti (read-only, Production `2dd56709`):** 11:51:16 balasan "saya kurang tau ada apa saja bisa jelasin?" atas klarifikasi Guide diusulkan model sebagai `NEW_QUESTION` dengan menu topik, sehingga backend menyimpannya sebagai langkah 1 yang dinilai. 11:51:46 pilihan topik owner tidak dapat dinilai, menjadi `NEW_QUESTION`, mode QUESTION, menu tersuspend dan pertanyaan latihan yang tampil tidak bisa dinilai. 11:53:05 "iya" dibalas "tidak ada pertanyaan yang menunggu jawaban".
- **Akar masalah (kontrak prompt/history, bukan transisi backend):** balasan atas klarifikasi dijalankan sebagai mode yang bertanya (`effectiveAction`) dengan aturan mulai "Mulai panduan… (atau konsep dasar jika kosong)". Tidak ada aturan untuk user yang belum memilih, sehingga bertentangan dengan larangan menu topik sebagai pertanyaan panduan. Follow-up tanpa pending tidak punya status selain jawaban yang dinilai atau topik baru, dan di history follow-up diletakkan di akhir teks lalu dipotong pada 600 karakter. Transisi backend sudah benar untuk proposal yang tepat (regression yang mendokumentasikannya lolos di source lama).
- **Keputusan:** ta2-p8 / ta3-p13: `BALASAN KLARIFIKASI` hanya untuk balasan atas klarifikasi, yaitu `ASK` yang dipetakan `effectiveAction` ke mode yang bertanya (review 8cdc642: sebelumnya berlaku untuk semua action selama pending CLARIFICATION, termasuk "Jelaskan saja", tombol mode dan Explain Chart). ta2-p8/ta3-p13 belum pernah dirilis; isinya final pada commit ini; aturan tawaran tanpa penilaian di PEMAHAMAN PESAN; history menyimpan `follow_up` sebagai field sendiri yang tidak dipotong. State machine, guard, intent yang diizinkan, assessment, context binding dan UI tidak diubah. Exit/Resume/"Jelaskan saja" tetap eksplisit.
- **Batas:** regression memakai draf mock. Kepatuhan model nyata pada ta2-p8/ta3-p13 belum dibuktikan sampai smoke hosted yang disetujui.
- **Triase Explain Chart (repair 11:46) — inferensi, bukan fakta teramati:** draf pertama tidak tersimpan, hanya pesan validasinya. Pecahan "2345"/"82" dan "2257"/"83" cocok dengan pembulatan dua desimal close fixture 2345.81711928 dan 2257.829967 yang ditulis dengan koma desimal, dan tokenizer `\b\d+(?:\.\d+)?\b` memecah token di koma. Ini mendukung dugaan format desimal koma, tetapi tidak membuktikan teks asli model persis "2345,82"/"2257,83". Validator dipertahankan: angka chart harus persis sama dengan bukti.

## D-76 — target Production terpisah dan hardening lookup SQL (21 Oktober 2026)
Owner memilih organisasi AI Trading Mentor dan menegaskan pemisahan yang benar. Quote proyek Supabase baru USD0/month pada plan Free; dibuat `mpimwcjehdbgzlpbwgbo` di ap-southeast-1, bukan branch/clone/import Preview. Vercel baru `prj_FlqVtjqellFMSOeptE6GAGa3OYgl`; env awal production-only, tidak ada deploy/Git connection/domain. Secret/account/ledger tidak disalin.
Advisor menemukan 19 fungsi invoker memakai search_path mutable. Tambahkan migration additive yang hanya SET search_path='', tanpa menaikkan privilege/mengubah body. Regression caller-schema hijack gagal pada schema lama dan lolos sesudahnya; 14 SQL tests PASS. Semua 15 metadata migration diselaraskan ke filename source sesudah SQL/history hash diverifikasi. [Hasil aktual](reviews/PRODUCTION-CLOUD-SETUP.md).
Auth proyek baru masih disable_signup=false; konektor tidak memiliki operasi Auth config/secret key. Ini blocker rilis, bukan klaim Production selesai. Tidak memalsukan akun/verification/consent via SQL. Dashboard fallback harus mengikuti persetujuan tool Browser; budget AI lama tetap berlaku dan belum digunakan.

## D-75 — implementasi Production owner, disetujui 20 Oktober 2026
Owner menjawab “ok next kerjain aku setuju” atas paket D-74: satu akun, 14 hari sejak aktivasi, maksimum USD5 / 250 HTTP / 125 generation, smoke bagian jatah 40 HTTP / USD1, tanpa perpanjangan otomatis. Biaya infra tambahan belum disetujui. Consent pemrosesan konteks Production tetap ditampilkan di app sebelum AI. Aktivasi memerlukan target/credential Production terverifikasi; bukan menyalin data/approval Preview.
Implementasi memakai adapter/validator/ledger existing. RPC Production baru terpisah dari semantics RPC Preview: satu scope lintas percakapan, cek owner/consent/aktivasi/expiry/kill switch serta cap smoke/total atomik sebelum setiap HTTP. Migration additive tidak membuat akun/scope aktif. Izin display dan AI chart terpisah; review sumber fixture tetap asli. Izin upload Production tetap satu chart kualitatif; harga gambar nyata tidak disahkan.
Hasil aktual dicatat setelah checks; belum klaim deploy/PASS.

## D-74 — persiapan Production MVP setelah merge chart Preview (20 Oktober 2026)
- Owner meminta “kelarin aja dlu … mau productionnya enak”. Target kerja yang disarankan: Production terbatas untuk akun owner, alur teks/chart historis/upload satu chart yang utuh, beberapa percakapan, batas biaya agregat dan rollback. Ini scope persiapan, bukan klaim Production selesai atau persetujuan nominal biaya.
- PR #1 merged `35ae6d8`; run source terakhir [39357682211](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39357682211) PASS. UAT manual owner tidak diulang.
- Audit read-only menemukan env yang terdaftar hanya Preview pada project mentor yang ditemukan; belum ada target/env Production terverifikasi. Permit AI Preview, binding satu percakapan, hash gambar uji, serta guard chart perlu pekerjaan Production eksplisit. Tidak cukup memindah deployment atau membuka display saja.
- Pisahkan Production dari Preview; pertahankan limiter/ownership/provenance/kebijakan kualitatif. Chart live/TA4, merek dan collapse persisten tidak menjadi syarat MVP ini. Undangan/SMTP menjadi fase akses pengguna lain.
- [Paket konkret](phases/PRODUCTION-MVP.md) memuat urutan, gate dan proposal 14 hari / USD5 / 250 HTTP / 125 generation, termasuk smoke 40 HTTP / USD1. **Proposal belum disetujui**; biaya infra/credential target dan izin konteks Production belum diputuskan. Tidak membuat approval fiktif, memanggil model atau provisioning berbayar.
- Hasil saat pencatatan: dokumentasi/audit saja, tanpa perubahan source aplikasi, deploy, cloud/Auth/env, migration, approval, ledger atau budget. Gate Production tetap terbuka.

## D-73 — DB/E2E pada runner CI terisolasi (20 Oktober 2026)
- Owner meminta melanjutkan gate DB/full-stack E2E sebelum merge chart Preview.
- Runtime Codex tidak memiliki Docker CLI/daemon. Gunakan GitHub Actions Ubuntu dengan Supabase lokal ephemeral, CLI dari package-lock, migration up --local, akun dev, Playwright Chromium dan provider simulasi. Tidak memakai secret repo/cloud, reset data existing, eval/provider nyata atau deployment.
- Workflow hanya pull_request, checkout HEAD PR, token contents:read, actions dipin ke commit, tanpa pull_request_target. Env AI dikosongkan dan preview live off. Hasil aktual dicatat di TA6-HISTORICAL-PREVIEW; menambahkan workflow bukan bukti tes lulus.
- **Hasil (20 Okt):** run [39356324276](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39356324276) pada b4a4f2f **PASS** seluruhnya: lint, typecheck, unit 487/487, DB 99/99, upload keyboard 3/3, baseline E2E 62/62, serta build dengan 5 trace dan audit bundle (2 nilai / 1196 file, nihil).
- **Penyebab terbukti:** run sebelumnya hanya gagal pada tes pertama setelah `next dev` baru start. Log server CI menunjukkan `GET /` pertama 3,8–4,3 s (kompilasi Next 3,5–4,0 s) vs 84 ms saat hangat. Total login sampai percakapan siap 5108 ms, melewati jendela `expect` 5 s.
- **Keputusan:** `e2e/warmup.ts` (globalSetup) mengunjungi setiap halaman/route sekali lewat request nyata sebelum suite. Tanpa menaikkan timeout, sleep, retry atau mengurangi assertion. Log request server, trace kegagalan dan artifact `test-results` disimpan sebagai bukti.
- **Belum terbukti:** penyebab timeout filechooser di run [39352350960](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39352350960) (tes ke-46, server hangat). Sejak 73349c0 (tunggu tombol enabled + `uploadBtn.press("Enter")`) tes itu lolos 3/3 + 2 baseline. Bila muncul lagi, artifact memuat trace untuk diagnosis.

## D-72 — display chart historis pada Preview privat (19 Oktober 2026)
- Owner meminta melanjutkan chart historis Preview setelah M3 CLOSED.
- Izin display dipisahkan dari izin AI: Preview target cocok + flag khusus + allowlist UUID sesi; create/read tetap memeriksa ownership. Production ditolak.
- Review asli fixture, fingerprint, sumber, candle dan guard AI tidak diubah. Scope display bertambah berdasarkan instruksi owner; bukan persetujuan chart ke provider/model.
- Detail dan hasil: [TA6-HISTORICAL-PREVIEW](phases/TA6-HISTORICAL-PREVIEW.md).

# Decisions and open questions
Version 0.1 · 3 Oktober 2026

## Baseline decisions
| ID | Keputusan | Alasan / kapan ditinjau |
| --- | --- | --- |
| D-01 | Tutor education, tidak personal signal/execution | Sesuai tujuan produk dan pemisahan VSignal/VMax |
| D-02 | Nama kerja AI Trading Mentor | Konsisten dengan desain; brand A/URUM belum disahkan |
| D-03 | Custom Rules = preferences terstruktur + textbox pendek | User biasa tidak perlu prompt engineering |
| D-04 | Tanpa label level wajib | Keahlian berbeda per topik |
| D-05 | Server flow + schema + provenance + evals | Prompt saja tidak memberi kendali yang cukup |
| D-06 | GeminiProvider pertama; kandidat gemini-3.8-flash | Official directory terverifikasi; benchmark/access belum |
| D-07 | Satu backend modular, host-first | Membatasi infra dan integration debt |
| D-08 | Text → historical structured → image → host multi-chart | Bisa diverifikasi per sumber, menghindari fake live UI |
| D-09 | 20 lessons + retrieval baseline | Mulai dari kualitas, bukan ratusan dokumen/vector infra |
| D-10 | No fine-tuning MVP | Belum ada failure evidence/dataset |
| D-11 | No inferred cross-chat profile MVP | Hindari overreach dan reset controls palsu |
| D-12 | Exact image prices require confirmation/verification | Observer extraction dapat salah walaupun JSON valid |

## Assumptions, bukan fakta terverifikasi
- Existing site bisa menerima module mentor; source belum dibaca.
- Trading content reviewer tersedia; identitas/review belum diperoleh.
- Source chart dapat diakses melalui adapter; screenshot tidak membuktikan.
- Gemini quota, cost budget, data terms dan latency cocok; belum diuji pada account user.
- Figma design belum diekspor menjadi source.
- Desktop-first sesuai request; fallback responsif tetap diperlukan.

## Questions untuk TA0
| Question | Dampak | Default bila belum tersedia |
| --- | --- | --- |
| Repo website dan export Figma ada di mana? | Reuse layout/component/framework | Local isolated prototype, tidak overwrite host |
| Host expose OHLC/visible range atau widget saja? | Bisa authoritative platform analysis? | Historical fixture + image, label jelas |
| Auth/session/persistence host? | Ownership dan integration | DEV Supabase terpisah |
| Siapa reviewer materi? | Curated knowledge release | Draft tidak otomatis approved |
| Budget provider dan account tier? | Quota/paid smoke | No paid usage di luar budget; local fixtures dahulu |
| Deadline/scope supervisor? | Prioritas dan jadwal | Rentang roadmap, tanpa mengarang week target |
| Brand/language resmi? | UI naming/copy | Nama kerja AI Trading Mentor, bahasa Indonesia |

Tidak perlu menunggu semua jawaban untuk audit dan local prototype spec. Tasks yang bergantung auth/data/credentials asli tetap ditandai blocked sampai tersedia. Jangan mengklaim production integration selesai.

## Official sources checked 3 Oktober 2026
- https://ai.google.dev/gemini-api/docs/models — mencantumkan gemini-3.8-flash stable; embedding-2 ditampilkan sebagai endpoint preview.
- https://ai.google.dev/gemini-api/docs/structured-output — JSON Schema support dengan application value validation.
- https://ai.google.dev/gemini-api/docs/image-understanding — input image supported.
- https://ai.google.dev/gemini-api/docs/interactions-overview — endpoint documentation tersedia; lifecycle/SDK di audit implementasi.
- https://ai.google.dev/gemini-api/docs/pricing — sumber untuk account/budget check, bukan janji free tier.

Diskusi sebelumnya bukan authority model/API. Hindari klaim endpoint embedding tanpa suffix atau tanggal GA jika belum diverifikasi.

## TA0 audit — 4 Oktober 2026
### Fakta yang ditemukan (diperiksa di mesin lokal)
| Area | Temuan |
| --- | --- |
| Folder project | `/Users/viqahhh/ai-trading-mentor` hanya berisi planning pack (README, AGENTS/CLAUDE, docs/, evals/, prompts/). Tidak ada package.json, source, lockfile, `.env` atau tests. Bukan git repository. |
| Website host A/URUM | Tidak ditemukan di folder project maupun home directory. Framework, komponen UI, auth, persistence, chart renderer dan akses OHLC/visible range host: **tidak tersedia untuk diaudit**. |
| ~/VSignal | Repo terpisah (github.com/Viqahh/VSignal): signal/research platform, `apps/web` Next 16.3.4 + React 19 + Tailwind 4 + zod 3 + Vitest + Playwright, tanpa chart library dan tanpa UI A/URUM. Sesuai PRD §2 bukan host mentor; **tidak dibaca lebih jauh, tidak diubah, datanya tidak dipakai**. Hanya dijadikan referensi konvensi tooling owner. |
| Toolchain lokal | node 22.23.2, npm 10.9.8, pnpm 11.11.0, git 2.50.1, Docker 29.4.0, gh 2.93.0. Supabase CLI global tidak ada (tersedia sebagai npm package `supabase` 2.119.0). |
| Credentials | Tidak ada GEMINI_API_KEY / Supabase env di shell. Tidak ada budget/account tier yang diberikan. |
| Figma | Hanya satu screenshot desktop. Figma connector di sesi ini belum terautentikasi; export/link belum ada. |
| Screenshot | Menampilkan label "Chart context connected", "Mentor enabled", "All systems operational" dan anotasi ①. Ini mockup visual; **tidak membuktikan** connector chart, status sistem, atau anchor anotasi bekerja. |

### Verifikasi sumber resmi (4 Oktober 2026, tanpa paid call)
- Models directory: `gemini-3.8-flash` tercantum "New Stable". Belum diuji pada account user.
- Interactions API: GA (Juni 2026), direkomendasikan untuk proyek baru; `generateContent` tetap didukung (legacy). Default `store=true` dengan retensi server 55 hari (paid) / 1 hari (free); `store=false` tersedia. Minimum `@google/genai` ≥2.3.0.
- Structured output (Interactions): `response_format` dengan `mime_type: application/json` + `schema` (subset JSON Schema: type, properties, required, additionalProperties, enum, items, min/maxItems, format date-time; schema besar/dalam bisa ditolak).
- `@google/genai` 2.27.0 (npm, 2 Okt 2026): type defs memuat `interactions.create` params `system_instruction`, `response_format`, `store`, `generation_config.max_output_tokens`, dan `abortSignal`/`timeout` di request options. Diperiksa dari `.d.ts`, belum dijalankan.
- Pricing gemini-3.8-flash: free tier ada; paid $0.75/1M input, $3.75/1M output s.d. 31 Des 2026 (naik 2× mulai 1 Jan 2027). **Konten free tier dipakai untuk meningkatkan produk Google**; paid tier tidak.
- Next.js 16.3.8: `middleware` deprecated → `proxy.ts` (Node runtime). Docs menegaskan auth harus tetap dicek di setiap handler, bukan hanya di proxy.
- Versi npm saat audit: next 16.3.8, react 19.3.0, zod 4.6.5, @supabase/supabase-js 2.117.2, @supabase/ssr 0.12.7, vitest 5.0.3, @playwright/test 1.63.0. Pin exact di TA1.

### Keputusan TA0
| ID | Keputusan | Alasan / kapan ditinjau |
| --- | --- | --- |
| D-13 | **Isolated local prototype** di folder ini (root app = root planning pack). Tidak membuat/menimpa website host, tidak menyentuh VSignal. | Host source tidak tersedia. Tinjau saat repo host diberikan (TA4): module `src/mentor/*` dipindah sebagai package/folder, bukan rewrite. |
| D-14 | Stack: Next.js 16 App Router + TypeScript strict + zod 4 (runtime schema tunggal, types diturunkan) + Tailwind 4 + Vitest + Playwright, npm. | Sesuai ARCHITECTURE; konvensi sama dengan repo owner lain sehingga mudah dirawat. |
| D-15 | Persistence + auth TA1: **Supabase lokal** (CLI via devDependency + Docker) dengan Auth email/password dev users, RLS, dan migrations additive. Hosted DEV project baru dibuat bila owner memberi akses. | "DEV Supabase terpisah" tanpa biaya/akun; ownership dan RLS bisa diuji nyata. Bukan auth host; UI tidak mengklaim integrasi. |
| D-16 | Provider: GeminiProvider via **Interactions API** (`@google/genai` pinned), `store=false`, stateless per turn (history dikirim dari DB app, bukan `previous_interaction_id`). Satu tutor call + maksimal satu repair atau satu fallback (D-24). | GA + direkomendasikan; `store=false` menghindari retensi server-side dan menjaga history milik app. Tinjau jika smoke test menunjukkan `response_format` tidak stabil → fallback `generateContent` dicatat sebagai keputusan baru, bukan diam-diam. |
| D-17 | **Tidak ada paid API di TA0/TA1.** Tests/CI/e2e memakai provider test double terinjeksi (hanya `NODE_ENV=test`). Provider eval nyata hanya manual (`npm run eval:ta1`) setelah owner memberi key + budget. Free-tier key hanya untuk prompt sintetis tanpa data user, karena konten free tier dipakai Google. | Instruksi user + temuan pricing. Pilot dengan user nyata memerlukan paid tier atau keputusan owner tertulis. |
| D-18 | Tanpa key, server mengembalikan error terkontrol `PROVIDER_UNCONFIGURED` (503) dan UI menampilkan "Mentor AI belum dikonfigurasi" — tidak ada jawaban palsu. | AGENTS: jangan klaim fitur bekerja. |
| D-19 | Draft model ditambah field `turn_intent` (ANSWER_TO_PENDING / NEW_QUESTION / OUT_OF_SCOPE / NEEDS_CLARIFICATION) dan `assessment` (CORRECT / PARTIAL / INCORRECT / null). Backend tetap pemilik transition dan menolak kombinasi yang tidak valid untuk state. | Menghindari classifier call terpisah (budget ≤2 call). Model hanya mengusulkan; backend memvalidasi allowlist per state dan menulis transition. Diselaraskan di DATA-CONTRACTS §4, MENTOR-CONTRACT, ARCHITECTURE (TA0-review). |
| D-20 | Error code tambahan: `PROVIDER_UNCONFIGURED` (503), `PREFERENCES_UNSUPPORTED` (422 — additional_instruction meminta override invariant), `FEATURE_UNAVAILABLE` (422 — attachment/compare sebelum fasenya). | Error contract perlu kode jujur untuk kondisi TA1. Diselaraskan di DATA-CONTRACTS §6 dengan HTTP/retryable per code (TA0-review). |
| D-21 | Knowledge TA1: 20 lesson dibuat berstatus **draft**. Retrieval hanya memakai `approved`; selama 0 approved, jawaban berlabel "penjelasan umum" tanpa citation kurikulum. Retrieval diuji dengan fixture approved di tests. | Reviewer belum ada; jangan mengklaim curated tutor. |
| D-22 | UI TA1: panel mentor sesuai screenshot; area chart = empty state "Chart belum terhubung · tersedia di TA2". Tab chart, Pin, Compare, Upload image dinonaktifkan dengan alasan. "All systems operational", Learning hub dan "Mentor enabled" tidak ditampilkan. | Figma bukan bukti fitur; PRD §7 dan UX-SPEC. |
| D-23 | TA1 punya dua gate: **A engineering** (mock/test double, wajib) dan **B evaluasi AI nyata** (NOT_RUN sampai key+budget). Mock tests tidak dipakai sebagai bukti kualitas mentor. | Mencegah klaim kualitas dari test double; Gate B wajib sebelum pilot/mini-UAT. |
| D-24 | GeminiProvider tunggal dengan `primary_model` + `fallback_model` configurable; fallback disabled default, aktif hanya setelah capability check + eval slice critical tercatat. Hanya untuk error sementara eligible (fail-closed), maksimal 1, berbagi batas ≤2 call/attempt, deadline 30s dan token caps dengan repair; retry SDK dimatikan. Input beku, schema dan validator identik. Tambah code `PROVIDER_UNAVAILABLE` (502). | Ketahanan terhadap gangguan provider sementara tanpa menghindari policy/billing/auth dan tanpa percobaan tersembunyi. Temuan: `@google/genai` 2.27.0 `.d.ts` — `retryOptions.attempts` default 5 dan `maxRetries` per request, jadi retry harus dimatikan eksplisit. Nama fallback model ditetapkan nanti dengan bukti eval. |
| D-25 | Koreksi TA1 sebelum implementasi: (1) **backend-only writes** — tabel/RPC tanpa grant untuk anon/authenticated (RLS tanpa policy sebagai lapisan kedua), server memverifikasi session lalu memakai service role dengan owner id eksplisit; menggantikan rencana TA0 "session client user, bukan service role". (2) Maksimal satu turn PENDING per conversation (unique partial index) + lease 45 s + attempt_token; finish hanya oleh pemegang token; tidak ada transaksi selama provider call. (3) Turn existing di-resolve setelah ownership dan sebelum cek revision; replay tanpa provider/quota; payload beda → IDEMPOTENCY_CONFLICT; retry hanya bila retryable, attempt < 2, tidak stale, dengan input terikat. (4) Model tidak mengirim `mode`; backend menentukan mode akhir dari action + intent tervalidasi; ASK + NEW_QUESTION saat guide → QUESTION dengan pending disuspend, action RESUME_GUIDE melanjutkan. (5) Primary timeout 20 s di dalam deadline attempt 30 s; call kedua hanya bila sisa ≥ 8 s; ≤2 call; retry SDK dimatikan dan dibuktikan dengan hitungan HTTP request. (6) Revision 0 = default diterima; lessons tetap draft; Cancel di UI = berhenti menunggu, proses server tetap selesai dan dapat diambil lewat refresh/replay. Kode error baru: TURN_ACTIVE, IDEMPOTENCY_CONFLICT, plus MALFORMED/UNAUTHENTICATED/FORBIDDEN/NOT_FOUND/INVALID_INPUT/INTERNAL. | Review user 5 Okt 2026: mencegah client menulis state/quota, race antar turn, worker lama menimpa attempt baru, dan retry yang mengubah input. |
| D-26 | Deviasi implementasi TA1: CSS biasa tanpa Tailwind; pipeline di `service.ts` tanpa repo layer; satu tabel preference revisions; `MENTOR_API_MODE` dihapus; `scripts/eval-ta1.ts` dan flag `MENTOR_MODES_DISABLED` ditunda; e2e memakai `next dev` + `MENTOR_TEST_PROVIDER=1` (bukan NODE_ENV=test) dengan badge UI; PGlite (devDependency) menjalankan migration SQL di unit tests tanpa Docker. | Lebih sedikit dependency/file; eval tanpa key tidak berguna. PGlite memberi bukti SQL saat Docker tidak tersedia, bukan pengganti tests/db terhadap Supabase. |
| D-27 | Perbaikan review e810af3: (1) follow_up Guide non-null wajib tepat satu pertanyaan sebelum menjadi pending langkah berikutnya; (2) klarifikasi Guide/Practice/Check disimpan sebagai pending `kind: CLARIFICATION` (NEEDS_CONTEXT, step 0) dan balasan ASK diperlakukan sebagai action asal (`effectiveAction`) — tidak dinilai untuk Guide/Practice; klarifikasi tidak pernah disuspend; (3) UI melakukan refresh terbatas (2 s × maks 30) selama ada turn PENDING, berhenti saat terminal/unmount; (4) retry dengan prompt/knowledge/schema version berbeda ditolak (`VERSION_CHANGED` → 409 STATE_CONFLICT non-retryable) sebelum re-claim, via migration additive `20261005000001`. | Mencegah langkah tanpa pertanyaan, hilangnya tujuan mode setelah klarifikasi, UI macet pada PENDING, dan retry yang diam-diam memakai versi baru. |
| D-28 | Review a581eee: polling PENDING dipindah ke `startPolling` (fetch gagal sementara dihitung dalam batas 30 × 2 s yang sama; setelah batas tampil alert + tombol Muat ulang status; stop saat unmount/terminal). `PROMPT_VERSION` naik ke `ta1-p2` karena compiler prompt berubah di D-27; turn gagal `ta1-p1` tidak di-retry dengan prompt baru (VERSION_CHANGED). | Polling tidak boleh berhenti diam-diam; versi prompt harus mencerminkan perubahan compiler agar retry/eval terikat ke prompt yang benar. |
| D-29 | Persiapan Gate B TA1: runner E01–E11 dengan E07 multi-tahap (Guide → jawaban sintetis → assessment → transisi), 5× seluruh alur untuk kasus critical, primary model saja (fallback dipaksa off), input sintetis. Batas penuh 86 call. Budget call + biaya dicadangkan per run (worst case) sehingga habis = INCOMPLETE tanpa run parsial. Persetujuan live = file `evals/gate-b-approval.json` yang diisi owner (tier, data terms, budget, harga); agent tidak mengisinya. Lembar review manusia dibuat kosong (rubric, critical, reviewer). | Gate B harus terukur dan dibatasi biaya, tanpa klaim kualitas dari cek mekanis atau penilaian fiktif. |
| D-30 | Schema approval Gate B dibedakan per tier: `free` menerima `max_cost_usd` dan harga per 1M token = 0 (batas call tetap wajib); `paid` tetap wajib positif. Owner menyetujui free tier dengan input sintetis saja dan memahami konten free tier dapat dipakai Google (sesuai D-17). | Free tier tidak menimbulkan biaya; biaya 0 tidak boleh menghentikan run, sedangkan batas 86 call tetap mengikat. Amend setelah live pertama: status run COMPLETE hanya bila semua tahap provider menghasilkan output model (valid atau invalid); error provider (503/429/timeout) = gap coverage → INCOMPLETE. Free tier dipacing (bukan retry): jarak awal tahap provider = 60 s / RPM × 2 call (5 RPM teramati → 24 s); override `EVAL_RPM`. |
| D-31 | Pacing eval diganti rate limiter sliding-window di level request (maks RPM request start dalam setiap [t, t+60 s), termasuk repair). Sebelum tiap tahap runner menunggu 2 slot (primary + repair) di luar deadline attempt; tunggu di dalam attempt dipotong dari timeout, dan request tidak dikirim bila melewati deadline. 429/quota menghentikan seluruh run. Approval `max_calls` = total lintas run; ledger `evals/gate-b-usage.json` mencatat pemakaian dan preflight menolak EVAL_MAX_CALLS > sisa. | Review 1e1d92e: jarak 24 s antar tahap masih bisa menghasilkan 6 request/60 s (primary+repair). Budget owner 86 total, bukan per run. |
| D-32 | Kandidat cadangan `gemini-3.5-flash` diuji satu smoke E01 (override hanya untuk proses itu; default primary tetap `gemini-3.8-flash`, fallback tetap disabled, prompt ta1-p2/schema/validator/store=false/limiter/retry SDK off tidak berubah). Hasil: 1 call, HTTP berhasil tetapi Interaction `status: incomplete` tanpa `output_text` → FAILED (UNKNOWN → PROVIDER_UNAVAILABLE, tanpa repair). Kandidat **tidak** diaktifkan dan belum lolos capability check. Hipotesis (belum diverifikasi): `max_output_tokens` 1.200 habis sebelum output (mis. thinking tokens); provider belum mencatat usage/alasan pada status non-completed. | Smoke gagal bukan bukti model tidak cocok, dan smoke berhasil pun tidak cukup untuk mengaktifkan fallback (§5.6 butuh capability check + eval critical). |
| D-33 | Integrasi Gemini diperbaiki per docs resmi (thinking, Interactions API, dicek 6 Okt 2026): `generation_config.thinking_level="low"` eksplisit untuk gemini-3.5-flash dan gemini-3.8-flash (default mereka medium; `max_output_tokens` mencakup thinking + jawaban), cap tetap 1.200. Respons `incomplete` (dan `budget_exceeded` yang deprecated) = kelas `INCOMPLETE`, dibedakan dari HTTP 503, fail-closed (OUTPUT_INVALID non-retryable, tanpa repair/fallback/continuation, tanpa output parsial). Diagnostik per call disimpan sukses/gagal: model, interaction_status, http_status, error_codes, input/output/thought tokens, output_present, continuation_token_present (null = tidak dilaporkan; nilai token, thought, prompt, key, headers tidak dicatat). Thought tokens dihitung sebagai output untuk biaya. Request memakai tipe SDK 2.27.0 tanpa `as never`; opsi yang dipakai SDK untuk interactions: `retries: {strategy: none}`, `timeout_ms`, `fetch_options.signal` (opsi `maxRetries`/`retryOptions` lama dihapus). | Smoke 3.5-flash sebelumnya `incomplete` tanpa diagnostik: cap 1.200 dengan thinking default medium; adapter membuang usage. Smoke sesudah perbaikan VALID. |
| D-34 | Perbaikan dari integrasi nyata (Supabase lokal + browser), Gate A: (1) `[auth.email] enable_signup=true` — nilai false mematikan provider email sehingga login gagal; signup publik tetap mati via `[auth] enable_signup=false` (terverifikasi 422 signup_disabled). (2) Cek origin membandingkan host Origin dengan header Host (req.url bisa ternormalisasi ke host lain di dev → semua mutasi 403). (3) Body JSON dibaca sebelum await lain agar Cancel setelah request terkirim tidak menghilangkan turn. (4) Aksi/Kirim nonaktif sampai conversation+preferences siap (klik awal sebelumnya hilang diam-diam). (5) Drawer: baris konfirmasi vs aksi diberi key berbeda — React memakai ulang tombol "Lanjut edit" sebagai submit sehingga klik menyimpan preferensi. (6) Setelah Cancel, polling berlanjut sampai turn yang dibatalkan terminal (turn bisa belum ada saat reload pertama); notice cancel hilang saat terminal. (7) Effect scroll tidak lagi mengembalikan Promise dari `scrollIntoView`. | Ditemukan oleh test:db/e2e/browser; tidak terlihat oleh unit/PGlite. |
| D-35 | Coverage eval: tahap dianggap teramati hanya bila model benar-benar mengembalikan output (call record `outcome` OK/INVALID). INCOMPLETE tanpa jawaban (dipetakan ke OUTPUT_INVALID oleh generate), 503, timeout dan skip = gap. HTTP 503 (TRANSIENT_UNAVAILABLE) kini menghentikan seluruh eval (`stopped_by: PROVIDER_UNAVAILABLE_503`), selain 429/quota (`RATE_LIMITED`). Laporan mencantumkan `summary.missing_detail` (kasus#repeat.tahap + alasan). Laporan live disimpan di `evals/reviews/` (ter-track) agar dapat direview lewat GitHub; dry-run tetap lokal. | Review: INCOMPLETE terhitung sebagai observasi; 503 terus menghabiskan budget. Amend setelah run penuh: 429 dengan "per day"/"daily" diklasifikasikan QUOTA_OR_BILLING (bukan TRANSIENT_RATE; tidak eligible fallback), karena free tier gemini-3.5-flash membatasi 20 request/hari. |
| D-36 | Prompt `ta1-p3`: aturan "KETEPATAN KONSEP" — jawaban definisi fokus pada pertanyaan; RSI oversold/overbought = momentum relatif, tidak disamakan dengan harga pasti jatuh/naik cepat dan bukan sinyal; contoh leverage wajib menyebut asumsi sederhana, biaya (fee/spread/funding-swap) dan margin call/likuidasi sebelum seluruh margin habis. Retry turn `ta1-p1`/`ta1-p2` ditolak (VERSION_CHANGED) sebelum provider. Cap output dapat dikonfigurasi `MENTOR_MAX_OUTPUT_TOKENS` (default tetap 1.200, rentang 256–8.192); kandidat eval 2.400 dengan thinking low, **belum terverifikasi model nyata**. Reservasi biaya eval memakai cap konfigurasi (bukan hardcode 1.200). | Temuan review output eval #1 (RSI, leverage) dan 2/21 call `incomplete` pada cap 1.200. Default produksi tidak diubah sebelum ada bukti. |

| D-37 | Handoff TA1 dibekukan pada ta1-p3; coverage konfigurasi baru 0/43, baseline ta1-p2 19/43 dipertahankan sebagai sejarah. Pekerjaan sekarang: audit bukti + gap UAT provider tiruan dan draft spec TA2; runtime/API/approval/ledger tidak diubah. Setelah quota pulih, subset E02/E05 maksimum 12 call dalam budget sisa, lalu human review; subset tidak menutup Gate B. Implementasi TA2 tidak dimulai otomatis. | Owner meminta pekerjaan konkret yang bisa berjalan sekarang dengan urutan jelas; status lama masih menyebut Docker mati, budget 44, dan primary belum dipanggil. |

| D-38 | Review cbc22ea dan kontrak spec TA2: UAT B selesai; C review spec selesai, dependency dataset/reviewer/renderer tetap terbuka. Baseline satu window fixture immutable tanpa pan/zoom perubahan range atau drawing editor; overlay hanya anchor OHLC harga/level reviewed. EXIT tetap tersedia saat mismatch, RESUME kembali ke snapshot terikat; context_id logis dipisahkan dari snapshot UUID. Prompt TA2 memerlukan regresi text yang terdampak. | Handoff masih meminta B; beberapa aturan snapshot/annotation belum cukup spesifik untuk implementasi. Tidak ada runtime/API/budget change. |

| D-39 | Pertanyaan Guide/Check/resume berada di area conversation yang scroll, bukan baris fixed panel; panel empat baris, bubble tidak flex-shrink, composer dua baris dengan resize max 160px, bantuan upload via title/aria-describedby. Tidak mengubah state/quota/provider. Regression layout mencakup active Check + quota error pada 1024×768. | Screenshot owner memperlihatkan chat menyusut meskipun UAT sebelumnya lulus. Verifikasi browser baru tetap diperlukan; e2e lama bukan bukti visual layout baru. |

| D-40 | Verifikasi D-39 Chromium diterima dari bukti ca026b2; Safari tetap belum diuji. TA2 memilih lightweight-charts 5.2.1 stable dengan API v5/native price marker dan atribusi Apache/NOTICE. Dataset belum dipilih: Binance Vision punya terms CC BY-NC-SA 4.0, komersial membutuhkan license terpisah; tidak menganggap MIT repo mengizinkan dataset komersial. Sumber OHLC berizin + reviewer tetap dependency. | Tutup pekerjaan UAT yang sudah lolos dan pilihan renderer dengan sumber resmi; hindari mengarang izin dataset. Docs saja, tanpa install/download data/provider call/TA2 code. |
| D-41 | Siapkan kandidat fixture WETH/USDC 1h dari Chainticks DEX Swaps CC BY 4.0, source revision pinned; satu pool Uniswap V2, 502 event → 16 candle pada 12 Mei 2026 00:00–16:00 UTC. Harga adalah execution ratio dan volume WETH, bukan BTCUSDT/ETHUSD atau mid pool. CSV asli terpilih, SHA-256, normalizer offline, anchor dan expected facts E17/E18 tersedia. Human review PENDING, runtime_enabled=false; tidak mengklaim kelengkapan log independen. | Owner meminta pekerjaan data konkret dengan research yang benar. Bitstamp perlu commercial agreement; Kaggle/mirror tidak membuktikan upstream rights dan sebagian mirror fill candle. Open Price CC BY 4.0 cocok secara publikasi, tetapi server unduh menolak akses. Chainticks berhasil diambil; window menghindari dust rounding di luar range tanpa menghapus event dalam range. Ini persiapan fixture, bukan implementasi runtime atau izin eval chart. |

| D-42 | Review independen kandidat D-41: semua 502 event/80 nilai/64 anchor cocok; reference 2290 berasal dari dust 0.000229 USDC. Ganti reference ke open 08:00 = 2292.45439017 (source_row 3571), tanpa mengubah CSV/OHLC. Perbaiki verifier assert/-O dan binding metadata/hash license; 17 skenario korupsi ditolak. Harga tetap execution ratio dua arah, untuk contoh pembacaan candle/evidence, bukan spot breakout/support-resistance. Review agent selesai; human PENDING, runtime false. | Owner meminta review fixture. Empat celah benar-benar direproduksi (decimals, cutoff, license, duplicate optimized); anchor semula numerik valid tetapi buruk secara kualitas contoh. D-42 supersedes pilihan reference D-41; source/window/agregasi tetap. Tidak mengaktifkan fixture atau memberi izin API/TA2 runtime. |

| D-43 | Owner menerima review eksternal Codex sebagai gate fixture development. D-42 setelah fixes dinyatakan APPROVED_FOR_DEVELOPMENT, reviewer AGENT dengan waktu/scope/approved_commit. Requirement human fixture review D-40–D-42 superseded untuk pengembangan lokal; human_review NOT_REQUIRED_FOR_DEVELOPMENT/null, tanpa persetujuan manusia fiktif. Fixture dependency selesai; runtime belum dibuat. | Owner meminta agent yang memutuskan kelayakan setelah review, bukan mengembalikan checklist kepadanya. Keputusan terbatas pada fixture lokal/engineering TA2; tidak mengubah gate kualitas jawaban AI, materi/pilot atau izin/budget chart API. Data/normalisasi tetap; 19 skenario korupsi ditolak termasuk reviewer attribution/scope. |

### Dependencies belum tersedia (status per 4 Okt 2026)
Tabel berikut adalah audit historis TA0; dependency terkini di STATUS/WORK-NEXT. Git, key/free-tier approval dan Supabase lokal sudah tersedia; source host/reviewer materi masih belum tersedia.
| Dependency | Blok fase | Default sementara |
| --- | --- | --- |
| Repo/source website host + auth/session host | TA4 | D-13 prototype lokal |
| Chart host: OHLC/visible range vs widget saja | TA2 (fixture), TA4 (host) | Fixture historis berlabel di TA2 |
| Figma file/export (tokens, settings/drawer variants) | Pixel fidelity | Tokens UX-SPEC + screenshot |
| GEMINI_API_KEY, account tier, hard spend budget | Provider smoke/eval TA1 | Test double; error PROVIDER_UNCONFIGURED |
| Persetujuan data terms untuk input user (free vs paid) | Pilot user nyata | Hanya data sintetis |
| Reviewer materi trading | Label "curated" | 20 draft, tidak approved |
| Hosted Supabase DEV project | Shared demo/pilot | Supabase lokal |
| Otorisasi git init/commit/branch | Commit TA1 | Ditanyakan pada prompt TA1 |
| Deadline supervisor | Prioritas | Rentang ROADMAP |

## Change log
2026-10-04 | D-13–D-22 | TA0 audit: host source absent, official docs rechecked, Interactions GA + store default, free-tier data usage | prototype lokal, Supabase lokal, no paid API, contract extensions | DATA-CONTRACTS §4/§6 (align di TA1), phases/TA1.md, STATUS.md | Claude (TA0)
2026-10-04 | D-19, D-20, D-23 | TA0-review: kontrak utama belum memuat turn_intent/assessment/error codes baru | DATA-CONTRACTS §4 (draft fields, envelope state/state_version), §6 (tabel code/HTTP/retryable + 503); MENTOR-CONTRACT (wewenang backend atas transition); ARCHITECTURE pipeline step 2; TA1 §5.2 allowlist, §9 Gate A/B | DATA-CONTRACTS, MENTOR-CONTRACT, ARCHITECTURE, phases/TA1.md, STATUS.md | Claude (TA0-review)
2026-10-04 | D-24 | Requirement fallback model; SDK retry default aktif (d.ts 2.27.0) | Primary/fallback config, eligibility fail-closed, shared call/deadline/token budget, SDK retry off, PROVIDER_UNAVAILABLE, log model_used/fallback_reason, mock tests fallback | ARCHITECTURE (model/budget), DATA-CONTRACTS §6, phases/TA1.md §5.4–5.6/§8.1/§9/§10, STATUS.md | Claude (TA0-review)
2026-10-05 | D-25, D-26 | Review koreksi TA1 + implementasi; Docker Desktop tidak start | Backend-only access, satu turn aktif + lease/token, urutan resolve turn, mode akhir oleh backend, RESUME_GUIDE, primary timeout, revision 0, Cancel semantics, kode error baru, deviasi implementasi | DATA-CONTRACTS §4–§7, MENTOR-CONTRACT, ARCHITECTURE, phases/TA1.md, STATUS.md | Claude (TA1) |
2026-10-05 | D-26 (amend) | Review TA1 + runner eval | Runner E01–E11 dibuat sebagai `evals/ta1.ts` + entry vitest (`npm run eval:ta1`, dry-run default, live dibatasi EVAL_MAX_CALLS); src memakai import tanpa ekstensi sehingga tidak bisa dijalankan `node` langsung, dan tidak menambah dependency runner. Perbaikan review: JSON-only mutasi, pasca-claim selalu finish, finish NOT_FOUND = error, expired PENDING tampil retryable | phases/TA1.md §7/§8/§10, STATUS.md | Claude (TA1) |
2026-10-05 | D-27 | Review e810af3 | Guide follow-up 1 pertanyaan, klarifikasi mempertahankan mode, polling PENDING terbatas, retry ditolak bila versi berubah | MENTOR-CONTRACT, DATA-CONTRACTS §5, phases/TA1.md, README, STATUS | Claude (TA1) |
2026-10-05 | D-28 | Review a581eee | startPolling dengan error dalam batas + kontrol muat ulang; PROMPT_VERSION ta1-p2 | phases/TA1.md §6/§9/§10, STATUS | Claude (TA1) |
2026-10-05 | D-29 | Persiapan Gate B | Runner multi-tahap, review sheet, preflight, budget call+biaya; live NOT_RUN (key, approval, EVAL_MAX_CALLS belum ada) | phases/TA1.md §8/§9, README, STATUS | Claude (TA1) |
2026-10-05 | D-30 | Owner mengisi approval free tier (biaya/harga 0, 86 call, sintetis) | Approval schema per tier; eval live dijalankan sekali (ta1-2026-10-05T07-59-05-943Z-live): 0/43 tahap teramati (6× 503 high demand, 32× 429 free tier 5 RPM); status lama salah tertulis COMPLETE → logika coverage + pacing diperbaiki; tidak di-rerun | evals/ta1.ts, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-05 | D-31 | Review 1e1d92e + smoke | Rate limiter per request, stop on 429, ledger budget total; smoke `ta1-2026-10-05T08-07-40-343Z-live` 1 call → HTTP 503 high demand → dihentikan | evals/ta1.ts, evals/gate-b-usage.json, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-06 | D-32 | Smoke kandidat gemini-3.5-flash `ta1-2026-10-06T05-55-36-166Z-live` | 1 call, Interaction status incomplete → FAILED; tidak diaktifkan; ledger 41/86 | evals/gate-b-usage.json, STATUS | Claude (TA1) |
2026-10-06 | D-33 | Docs thinking/Interactions + smoke `ta1-2026-10-06T06-05-12-863Z-live` | thinking_level low, diagnostik, INCOMPLETE class, tipe SDK; smoke 3.5-flash VALID (1 call, 657 in / 370 out / 186 thought tokens, 5,3 s); ledger 42/86 | src/mentor/providers/gemini.ts, core/generate.ts, evals/ta1.ts, phases/TA1.md §5.6, STATUS | Claude (TA1) |
2026-10-06 | D-34 | test:db/e2e/browser terhadap Supabase lokal | 7 perbaikan integrasi; Gate A PASS | supabase/config.toml, handler.ts, MentorApp.tsx, RulesDrawer.tsx, poll.ts, e2e, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-06 | D-35 | Eval penuh ta1-2026-10-06T07-32-35-051Z-live (gemini-3.5-flash, 44 cap) | Coverage via call outcome, stop 503, missing_detail, laporan di evals/reviews; 22 call, 19/43 teramati, berhenti 429 kuota harian 20/hari; classifier per-day = quota | evals/ta1.ts, evals/ta1.eval.ts, providers/gemini.ts, evals/reviews/, phases/TA1.md §9, STATUS | Claude (TA1) |
2026-10-06 | D-36 | Review output eval #1 | Prompt ta1-p3 (RSI, leverage, fokus definisi), cap terkonfigurasi + kandidat 2.400, reservasi budget memakai cap | compile.ts, config.ts, evals/ta1.ts, .env.example, phases/TA1.md §5.6/§11, STATUS | Claude (TA1) |

2026-10-06 | D-37 | Audit basis fc5b4f7 dan instruksi owner untuk pekerjaan offline berurutan | Selaraskan current vs historical evidence, WORK-NEXT, TA1-UAT, draft spec TA2; subset E02/E05 max 12 setelah quota; tanpa kode/API/budget change | STATUS, phases/TA1, phases/TA2, ARCHITECTURE, WORK-NEXT, TA1-UAT, README | Codex |

2026-10-06 | D-38 | Review commit cbc22ea (typecheck + unit90 PASS independen; e2e17 dari Mac) dan kontrak TA2 | Tutup B/C pada WORK-NEXT; perjelas snapshot window, marker, anchor, binding exit/resume dan version regression | WORK-NEXT, phases/TA2, STATUS, DECISIONS | Codex |

2026-10-06 | D-39 | Dua screenshot Safari owner: chat terkompresi saat Check/Guide aktif | Pindahkan guide ke scroll pane, ringkas composer, tambah regression layout; browser baru NOT_RUN di Codex | MentorApp, globals.css, e2e/mentor.spec, phases/TA1, STATUS | Codex |

2026-10-06 | D-40 | Review ca026b2 dan sumber resmi TradingView/Binance | Pilih renderer 5.2.1; catat native API/atribusi, audit batas sumber data; handoff tidak mengulang UAT | phases/TA2, STATUS, WORK-NEXT, DECISIONS | Codex |

2026-10-06 | D-41 | Pinned source/license + partisi Parquet 4.719 event, subset 502 event, normalisasi dan 6 kasus korupsi ditolak | Fixture draft 16 candle, preview/review sheet, provenance, verifier offline; E17/E18 numeric PASS, review manusia/chain completeness masih terbuka | fixtures/ta2/, phases/TA2, STATUS, WORK-NEXT, DECISIONS | Codex |

2026-10-06 | D-42 | Audit sumber/arithmetic independen + dust reference + verifier fail-open direproduksi | Anchor reference nondust, checks eksplisit/metadata/license, review_checks + AGENT-REVIEW + preview; reviewer manusia tetap null, runtime false | fixtures/ta2/, phases/TA2, STATUS, WORK-NEXT, DECISIONS | Codex (agent) |

2026-10-06 | D-43 | Instruksi owner menerima external agent review untuk fixture | APPROVED_FOR_DEVELOPMENT + metadata reviewer AGENT/scope, verifier/tests dan handoff selaras; reviewer manusia bukan blocker fixture lokal | fixtures/ta2/, phases/TA2, STATUS, WORK-NEXT, DECISIONS | Codex (agent) |

## Change log format
Tanggal | decision ID | fakta/benchmark baru | perubahan | affected docs/tests | owner.
Jangan menghapus alasan keputusan lama; tandai superseded ketika diganti.

## D-44 — TA2 runtime dan pemulihan sesi
7 Oktober 2026. Owner meminta melanjutkan implementasi yang terhenti, mempertahankan scope/perilaku sebelumnya. Baseline remote: 2f350d893457e3f8b6f3b6c356ef2ffb7fa3584a (D-43). Checkpoint lama tidak tersedia; source direkonstruksi dari baseline dan kontrak/catatan TA2, lalu diuji ulang. Ini bukan klaim bahwa byte source lama berhasil dipulihkan. Checkpoint pemulihan Git object: 8bf2867bed69d5589837f9d3a72f854f6e901208; commit final pada branch mempunyai parent D-43, tanpa merge/force/deploy.

Keputusan implementasi yang sama dipertahankan:
- Satu fixture reviewed WETH/USDC 1h, 16 candle UTC, reference pendidikan open 08:00 = 2292.45439017; data raw/candle tidak diubah. runtime_enabled=true dengan runtime_scope LOCAL_DEVELOPMENT_ONLY, production menolak fixture. Review AGENT D-43 tidak diubah menjadi review manusia/pilot.
- Snapshot backend immutable milik user + conversation; unique capture conversation/fixture/hash; API hanya menerima selector ID katalog. Migration baru 20261006000001; migration lama tetap utuh. Trigger/grants menolak update; composite FK mengikat snapshot/turn/owner; cascade conversation.
- Claim memeriksa owned snapshot dan pending/suspended binding sebelum quota, setelah replay/versi retry diselesaikan. CONTEXT_CHANGED nonretryable; pulihkan konteks atau EXIT. EXPLAIN_CHART hanya memakai provider bila ada snapshot. Chart request ke provider nyata ditolak sebelum claim/quota sampai chart terms/budget disetujui; approval sintetis TA1 tidak dipakai untuk chart.
- Prompt ta2-p1, envelope schema 2; aturan akurasi konsep p3 tetap. Model hanya mengusulkan evidence/annotation; backend meresolve nomor/time/price. Known refs, numeric provenance dan pemeriksaan relasi close terbatas berjalan pada validator primary/repair/fallback yang sama. Bukan pembuktian semantik lengkap; eval nyata tetap wajib. History difilter snapshot/source sebelum limit 8, termasuk shown_annotations untuk referensi nomor.
- Renderer lightweight-charts 5.2.1 memakai native price markers, UTC, fixed window/no pan/scale, attributionLogo + NOTICE/link/full license. Vite 8.3.2 yang sudah transitive dinyatakan direct dev dependency hanya untuk UI harness; tidak menambah production mock routes/framework.
- Enam UI tests menjalankan React/chart asli dengan semua API dimock di Chromium 153; screenshot 1440×900, 1024×768, 390×844. Review visual menemukan tick UTC panjang bertumpuk pada chart sempit; ticks dipendekkan HH:mm, date/timezone tetap di header/tooltip. Explicit canvas height menghindari loop autoSize; tidak menyembunyikan page errors. Composer/scroll diuji; mobile tetap layout bertumpuk, Safari/zoom 200%/kesetaraan final Figma belum diuji.
- 130 unit (termasuk 18 SQL/PGlite), UI 6, lint/typecheck/build dan dry-runs TA1/TA2 PASS pada source hasil pemulihan. Full Supabase 29 test dan Next e2e 19 test ditulis, NOT_RUN di sesi ini (Docker/stack tidak tersedia). Gate engineering TA2 OPEN, AI ta2-p1/schema2 NOT_RUN. TA1 historis Gate A PASS tidak otomatis menjadi integrasi TA2 PASS.
- Eval TA2 saat ini hanya dry-run E17–E20: 20 repeat terencana, 0 call/output; E20 memakai historical 2026-05-12, bukan mengarang data 2024 dari seed. Fallback/model/cap default, key, approval dan ledger tetap; owner usage 64/86, sisa 22. Tidak ada Gemini call, TA3 atau VSignal change.

Sumber primer: paket pinned README/LICENSE/typings 5.2.1; https://github.com/tradingview/lightweight-charts/blob/v5.2.1/NOTICE; https://tradingview.github.io/lightweight-charts/docs/api/functions/createSeriesMarkers; https://tradingview.github.io/lightweight-charts/docs/api/interfaces/SeriesMarkerPrice; panduan route handler Next 16.3.8 lokal; Supabase CLI 2.119.0 `migration up --help` untuk --local tanpa reset.

Change log: 2026-10-07 | D-44 | TA2 runtime + checkpoint recovery | snapshot/evidence/binding/renderer/tests + status engineering/quality terpisah | contracts/core/service/UI/migration/tests/evals/docs | Codex (agent).

## D-45 — Verifikasi full stack TA2 di Mac
7 Oktober 2026. Basis 0c049ab (fast-forward). Pelaksana Claude (agent) di Mac owner: npm ci, Docker 29.4.0 dan Supabase lokal proyek mentor yang sudah berjalan (tidak di-restart), `npx supabase migration up --local` menerapkan 20261006000001 secara additive tanpa reset. Provider tiruan; tanpa Gemini.

Kegagalan nyata dan perbaikan minimal:
- test:db 24/29 gagal, `invalid input syntax for type json` setelah claim. Penyebab: `history()` memberi array objek ke `.contains()`. postgrest-js menserialisasi array JS sebagai literal array Postgres (`cs.{[object Object]}`), bukan jsonb, sehingga setiap turn yang membutuhkan provider menjadi FAILED/INTERNAL di PostgREST nyata. PGlite/mock tidak melewati PostgREST sehingga unit tidak menangkapnya. Fix: kirim JSON string (`cs.[{...}]`) di service.ts. Kontrak/assertion tidak diubah.
- e2e "explain chart asks for context": race test. Conversation id dibaca dari localStorage sebelum conversation dibuat; assertion Explain Chart disabled sudah benar saat masih loading. Akibatnya GET /conversations/null, body tanpa expected_state_version, lalu 422 INVALID_INPUT. Fix: tunggu Guide Me enabled (conversation siap) lalu tetap assert Explain disabled tanpa chart.
- e2e "TA2 historical chart": race test. Kirim ditekan sebelum GET snapshot pada "Pulihkan chart panduan" selesai. Turn dikirim tanpa chart dan server menolak dengan CONTEXT_CHANGED (perilaku fail-closed yang benar). Fix: tunggu tombol Pulihkan hilang (restore selesai) sebelum Kirim.

Hasil: test:db 29/29 dan e2e 19/19, masing-masing lulus dua kali berurutan. Unit 130, test:ta2-ui 6, lint, typecheck dan build PASS. Gate engineering TA2 PASS; kualitas AI ta2-p1/schema2 tetap NOT_RUN. Default model/cap/fallback, approval/ledger (64/86) tidak berubah.

Change log: 2026-10-07 | D-45 | Full-stack TA2 Mac | fix contains jsonb, 2 sinkronisasi e2e, gate engineering PASS | service.ts, e2e/mentor.spec.ts, STATUS, phases/TA2, WORK-NEXT, DECISIONS | Claude (agent).

## D-46 — Pengiriman ditahan sampai snapshot siap
7 Oktober 2026. Owner meminta perbaikan bug UX D-45 dan bertanya untuk mencoba Gemini lagi. Scope: loading guard UI + regression; tidak mengubah server binding/prompt/schema/provider/migration, tidak mulai TA3.

- selectSnapshot reuse satu jalur untuk capture, lihat/restore, refresh dan resume. Ref mengunci post segera (termasuk Enter/direct form submit), state menampilkan loading dan men-disable context/mode/retry/send. finally melepas lock; error mempertahankan draft/pending dan menampilkan pesan. Resume tetap memakai selector hasil fetch secara eksplisit setelah lock dilepas, tepat sekali.
- Tests: UI11 PASS (6 existing +5 delay/error/resume), unit130 PASS, lint/typecheck/build PASS. Negative proof D-45 source gagal pada disabled-send; removing only post guard menghasilkan2 POST prematur; fixed source PASS. Initial Turbopack cache panic diselesaikan dengan hanya menghapus generated .next, bukan dependency/source/bundler config. Temporary Chromium runtime di luar repo, tidak menambah dependency.
- E2e historical test diperkuat memakai delayed real snapshot GET + disabled/Enter/direct submit/0 premature POST. Suite19 D-46 belum dijalankan di Work karena tidak ada Docker/stack; engineering PASS D-45 adalah baseline hasil Mac, bukan bukti regression baru.
- Preflight one text smoke E01/max2: approval valid,64 used/22 remaining, key tidak tersedia di Work. Tidak ada Gemini call. Approval existing hanya sintetis; mencoba text smoke pada ta2-p1/schema2 diperbolehkan dalam budget existing, tanpa mengasumsikan mutu atau provider availability. Process candidate override3.5-flash/cap2400/thinking low/fallbackfalse; default config unchanged. Chart terms/budget/live runner tetap memerlukan keputusan terpisah; fulltext86 +chart40 worstcase tidak muat di remaining22. Tidak mengubah approval/ledger atau membagi ulang total86.

Change log: 2026-10-07 | D-46 | UI loading guard + Gemini smoke handoff | preserve draft/binding, block premature sends, bounded text smoke after Mac regression | MentorApp, UI/e2e tests, README/STATUS/WORK-NEXT/TA2/TA2-UAT/DECISIONS | Codex (agent).

## D-47 — Menunggu kesiapan client pada test login
7 Oktober 2026. Review remote95e5c06: satu run e2e timeout dengan textarea kosong; targeted10/10 PASS tidak memastikan penyebab. Dugaan pre-hydration belum terbukti. Owner meminta perbaikan helper lalu smoke berikutnya.

Helper login menunggu tombol Muat chart historis enabled; sumber disabled `busy || contextLoading || !conv || !prefs` adalah kondisi aplikasi yang tersedia, sehingga tidak perlu hydration flag, delay atau dependency baru. Test PROVIDER_UNCONFIGURED memeriksa nilai textarea sebelum Kirim. Tidak mengubah aplikasi/provider/schema/prompt/approval/ledger. API assertion diverifikasi dari typings Playwright pinned1.63.0 lokal. Full stack/key hanya tersedia di Mac; hasil validasi D-47 harus dicatat terpisah dari D-46. Satu smoke text berikutnya max2 disetujui owner setelah e2e PASS dan preflight READY, tanpa auto-rerun/full/chart eval. Ledger tetap65/86/sisa21 hingga call baru benar-benar dilakukan.

Change log: 2026-10-07 | D-47 | client readiness guard pada helper e2e | tunggu kondisi aplikasi + assert input; selaraskan hasil Mac dan handoff bounded smoke | e2e/mentor.spec.ts, README, STATUS, WORK-NEXT, phases/TA2, TA2-UAT, DECISIONS | Codex (agent).

## D-48 — Pertanyaan aktif ditampilkan satu kali
7 Oktober 2026. Pelaksana Claude (agent) di Mac owner, basis 52caca7.

Temuan terkonfirmasi (D-39): MentorApp menampilkan `content.follow_up` di bubble AI dan `state.pending.question` lagi di kartu "Pertanyaan aktif". Jalur yang terdampak: Guide (setiap langkah), Practice, Check (prompt deterministik), klarifikasi sebelum mode, dan RESUME_GUIDE.

Keputusan:
- `Pending` tidak menyimpan id turn asal. Helper UI `activeQuestionTurnId` (src/mentor/ui/pending.ts) mengenali turn asal dari data yang ada:
  - menelusuri turn dari terbaru selama `envelope.state.pending` sama persis dengan pending aktif (mode, question, step, kind, context_binding);
  - turn tanpa envelope (FAILED/PENDING) dilewati;
  - di dalam rantai itu, turn terbaru yang `follow_up`-nya sama dengan pertanyaan aktif adalah penanya.
- Hanya `follow_up` turn itu yang disembunyikan, dan hanya selama kartu aktif tampil (awaiting atau klarifikasi). Teks identik di turn lain tetap tampil.
- Saat pending hilang (suspend, Jelaskan saja, Keluar, selesai), follow_up historis tampil kembali.
- Saat resume, turn RESUME menjadi penanya; bubble langkah asli tetap terlihat sebagai history.
- History, envelope, state, prompt, provider tiruan dan kontrak API tidak berubah.

Bukti: unit 7 kasus pending.test.ts; e2e 2 regression (Guide 5 langkah dengan teks berulang dari provider tiruan, refresh, suspend/resume, provider timeout, Jelaskan saja; Practice + Keluar, Check + refresh + jawaban, klarifikasi). Kedua e2e gagal (expected 1, received 2) bila penyembunyian dimatikan dan lulus dengan fix.

Change log: 2026-10-07 | D-48 | Pertanyaan aktif satu kali | helper turn asal berbasis state envelope + regression unit/e2e | ui/pending.ts, MentorApp, tests, STATUS | Claude (agent).

## D-49 — Guide demo berkembang dan selesai otomatis
7 Oktober 2026. Owner menemukan pertanyaan dan feedback template berulang pada preview; D-48 hanya deduplikasi bubble/kartu, bukan variasi pertanyaan antar langkah. Menyuruh user mengetik marker `[last]` bukan alur produk yang benar.

Test provider kini memakai lima pertanyaan berbeda yang tetap, lalu follow_up null menghasilkan COMPLETE melalui state machine existing. Urutan dipilih dari pending_question yang sudah tersedia; tidak menambah state/step pada prompt, API, database, atau dependency. Pending demo lama yang tidak dikenali ditutup supaya tidak memulai loop baru. Feedback dan ringkasan jelas simulasi, tidak mengklaim pemahaman murid. Keluar tetap deterministik dan tersedia kapan saja. Tidak menambah bank soal, shuffle, level kemampuan, grading nyata atau kurikulum curated.

`[repeat-question]` hanya mengaktifkan fixture pertanyaan berulang pada regression D-48; test itu mempertahankan assertion history/refresh/suspend/resume/failure. Marker `[last]` tetap kompatibel untuk internal test, tidak diperlukan user. Guide Gemini tidak dibatasi lima langkah dan prompt/model/schema tidak berubah; kualitas progresi model nyata tetap perlu eval.

Checks dan batas bukti: lihat STATUS D-49. Build/lint/typecheck/unit dijalankan di Work; UI actual React dengan API mock, bukan Supabase/Safari/human eval. Full-stack Mac belum dijalankan untuk D-49; tidak menyalin PASS21 D-48 sebagai PASS22.

Change log: 2026-10-07 | D-49 | default preview Guide tak lagi loop identik | finite demo + explicit repeat fixture + regression lifecycle | test-double, unit/UI/e2e, README/STATUS/WORK-NEXT/TA2/DECISIONS | Codex (agent, Ponytail full).

## D-50 — Prompt ta2-p2: perbaikan temuan kualitas E02/E05
8 Oktober 2026. Pelaksana Claude (agent) di Mac owner, basis f4c6f11. Tanpa panggilan Gemini.

External AI review atas run `ta1-2026-10-08T07-29-18-123Z-live` (ta2-p1; E02 5 repeat, E05 1 repeat; semuanya VALID secara mekanis). Ini bukan human review. Temuannya:
- E02:
  - oversold dijelaskan sebagai momentum turun "sangat cepat/kuat/ekstrem", bukan dominasi rata-rata penurunan;
  - kombinasi RSI + support disebut "skenario probabilitas tinggi" tanpa bukti;
  - jawaban koreksi miskonsepsi melebar ke langkah "sebelum memutuskan entry" dan "Sinyal buy".
- E05:
  - pada simple + concise, jargon "maintenance margin" tidak dijelaskan;
  - mekanisme margin call/likuidasi digambarkan seolah universal;
  - follow-up berupa soal hitung untuk pertanyaan definisi.

Perubahan prompt, minimal, hanya di `src/mentor/core/compile.ts`:
- RSI membandingkan rata-rata kenaikan dengan rata-rata penurunan. Oversold berarti penurunan rata-rata lebih dominan, bukan otomatis turun cepat, murah atau akan berbalik. Bukan sinyal; dapat bertahan lama dalam tren kuat. Rumus tidak wajib untuk pemula.
- Larangan menyebut kombinasi indikator/level "probabilitas tinggi"/akurat tanpa bukti di DATA.
- Pertanyaan konsep atau koreksi miskonsepsi fokus mengajar, tanpa instruksi entry. Contoh metode boleh bila relevan, bersyarat dan tanpa janji hasil.
- Leverage: asumsi, biaya, dan margin call/likuidasi tetap. Maintenance margin dijelaskan sebagai batas minimum dana/jaminan untuk mempertahankan posisi. Aturan/batas/waktu bergantung produk dan broker, bukan mekanisme universal. Istilah yang diperlukan dijelaskan singkat.
- Follow-up opsional di luar Guide/Practice; pertanyaan definisi tidak wajib diakhiri soal/hitungan.
- Preferences simple + concise menambah satu baris: hindari jargon yang tidak perlu, jelaskan istilah yang tetap diperlukan. Preferensi lain tidak berubah; snapshot default tetap.

Sumber verifikasi (dibaca 8 Okt):
- Fidelity Learning Center, RSI: RSI membandingkan rata-rata kenaikan dan penurunan; dapat bertahan overbought/oversold selama tren kuat.
- CFTC Customer Advisory forex: leverage memperbesar untung/rugi; bila pasar melawan, nasabah harus menambah dana atau posisi ditutup; persyaratan margin berbeda menurut dealer/produk.

Versi: PROMPT_VERSION `ta2-p1` → **`ta2-p2`**. Schema 2, state machine, validator, expected eval, model/cap/thinking/fallback, approval dan ledger tidak berubah. Laporan historis ta2-p1 tetap apa adanya. Retry turn FAILED dari ta2-p1 kini ditolak VERSION_CHANGED, sesuai aturan versi yang sudah ada (ditambahkan ke test SQL).

Checks: lint, typecheck, unit 144/144, build, `eval:ta1` dry-run (ta2-p2, 0 call) dan `eval:ta2` dry-run PASS. Prompt E02/E05 terkompilasi diperiksa: E02 memakai preferensi default (balanced, concise), E05 simple + concise. Ini hanya membuktikan wiring, bukan kualitas jawaban Gemini. DB/e2e tidak diulang (service/RPC/UI tidak berubah).

ta2-p2 belum dievaluasi live; human review PENDING; Gate B belum PASS. Ledger tetap 73/86, sisa 13.

Change log: 2026-10-08 | D-50 | prompt ta2-p2 dari external AI review E02/E05 | RSI definisi, tanpa drift entry, jargon simple+concise, margin bergantung broker, follow-up opsional | compile.ts, unit tests, STATUS, WORK-NEXT, DECISIONS, DATA-CONTRACTS, phases/TA2 | Claude (agent).

## D-51 — Prompt ta2-p3: aturan penilaian jawaban; eval meneruskan history dan fixture kalibrasi
8 Oktober 2026. Pelaksana Claude (agent) di Mac owner, basis ba0a932. Offline, tanpa panggilan Gemini.

External AI review atas E07 ta2-p2 (`ta1-2026-10-08T08-07-15-791Z-live`, bukan human review):
- Model bertanya *mengapa* menunggu candle close lebih aman. Jawaban fixture hanya mendefinisikan wick/close, tetapi dinilai **CORRECT** ("sangat tepat") dengan alasan fakeout/konfirmasi yang tidak ditulis murid (over-credit).
- Pertanyaan bergeser ke masuk posisi/stop loss.
- Close digambarkan sebagai tanda kekuatan "valid".
- Runner memanggil setiap tahap dengan history kosong, berbeda dari aplikasi.

**Prompt** (compile.ts):
- Blok baru PENILAIAN JAWABAN:
  - nilai terhadap pending_question yang sebenarnya;
  - jangan mengatribusikan alasan/istilah/kesimpulan yang tidak ditulis murid;
  - CORRECT = memenuhi tujuan pertanyaan, PARTIAL = relevan tapi belum lengkap (mis. hanya definisi saat ditanya "mengapa"), INCORRECT = konsep inti salah;
  - feedback menyebut bagian benar dan kurang secara spesifik;
  - jika PARTIAL/INCORRECT, follow_up melengkapi tujuan yang sama.
- MODE ASK merujuk blok itu.
- KETEPATAN KONSEP: candle close dapat menjadi bagian konfirmasi, bukan jaminan breakout bertahan atau transaksi berhasil.
- Kontrak/state machine tidak berubah. Langkah Guide tetap naik satu step setiap ANSWER_TO_PENDING ber-follow_up; isi pertanyaannya yang diarahkan ke tujuan sama.
- Tanpa classifier atau call tambahan.
- Versi **ta2-p2 → ta2-p3**; retry turn FAILED ta2-p2 ditolak VERSION_CHANGED.

**History:**
- Format item history dipindah ke helper bersama `toHistoryItem` + `HISTORY_TURNS` (compile.ts) dan dipakai service serta runner. Format sama: sections + follow_up, 600 karakter, 8 turn terbaru.
- Runner kini meneruskan history antartahap (termasuk tahap deterministik) seperti aplikasi.

**Fixture kalibrasi E31–E33** (seed-cases, non-critical, 1 repeat):
- State GUIDE dengan satu pertanyaan tetap: "Mengapa menunggu candle close dapat membantu sebelum menyimpulkan bahwa sebuah level support/resistance benar-benar ditembus?"
- History satu turn pengantar.
- Tiga jawaban sintetis ditulis penyusun spesifikasi, bukan oleh model yang diuji:
  - E31 lengkap → CORRECT;
  - E32 = jawaban E07 (definisi saja) → PARTIAL;
  - E33 salah (wick = close, sentuhan = breakout) → INCORRECT.
- Ekspektasi dan alasannya hanya di `semantic_expectation` laporan/lembar review; test memastikan tidak masuk system/input model.
- Cek mekanis (assessment ada, mode GUIDE, ≤1 pertanyaan) terpisah dan tidak membandingkan dengan ekspektasi. Reviewer manusia yang memutuskan.
- E07 tetap dinamis dengan jawaban historisnya; tidak diganti menjadi jawaban benar. Laporan historis tidak diubah.

**Batas bukti:**
- Unit/mock membuktikan wiring (history, isolasi ekspektasi, versi), bukan bahwa Gemini menilai dengan benar.
- Test double selalu menjawab PARTIAL; itu tidak bermakna sebagai kualitas.

**Checks:** lint, typecheck, unit 149/149, build, eval:ta1 dry-run (ta2-p3, 0 call, rencana penuh 92), eval:ta2 dry-run, test:ta2-ui 12/12, test:db 29/29 dan e2e 22/22 (Supabase existing tanpa reset; dijalankan karena service.ts berubah).

**Rencana evaluasi gabungan ta2-p3** (belum dijalankan; perlu keputusan budget owner karena sisa 5):
| Kelompok | Kasus | Repeat | Tahap provider | Minimum call (tanpa repair) | Worst-case call |
| --- | --- | --- | --- | --- | --- |
| Koreksi konsep (D-50) | E02 | 5 | 1 | 5 | 10 |
| Leverage simple+concise (D-50) | E05 | 1 | 1 | 1 | 2 |
| Alur Guide dinamis + history (D-51) | E07 | 5 | 2 | 10 | 20 |
| Penilaian reasoning Check | E10 | 1 | 1 | 1 | 2 |
| Kalibrasi assessment (D-51) | E31, E32, E33 | 1 masing-masing | 1 | 3 | 6 |
| **Subset terarah** | | | | **20** | **40** |
| Sisa E01–E11 untuk Gate B (E01, E03, E04, E06, E08, E11) | | 5/1 | 1 | 26 | 52 |
| **Suite penuh ta2-p3** (E01–E11 + E31–E33) | | | | **46** | **92** |

Approval dan ledger tidak diubah (81/86, sisa 5). Hasil ta2-p1/p2 tidak digabung dengan ta2-p3.

Change log: 2026-10-08 | D-51 | aturan penilaian + history eval + fixture kalibrasi | prompt ta2-p3, toHistoryItem bersama, E31–E33 | compile.ts, service.ts, evals/ta1.ts, seed-cases, tests, docs | Claude (agent).

## D-52 — Amendemen approval eval text: 86 → 173 call; tahap 1 E31–E33 ta2-p3
8 Oktober 2026. Instruksi owner di chat: batas total 173 call untuk evaluasi text sintetis ta2-p3, tetap free tier, biaya maksimal US$0, tidak mencakup eval chart.

`evals/gate-b-approval.json` diperbarui oleh Claude (agent) atas instruksi tersebut:
- `max_calls` 86 → **173**;
- `approved_at` 2026-10-05 → **2026-10-08**.

Identitas owner, `account_tier` free, `data_terms_decision`, `synthetic_inputs_only` true, `max_cost_usd` dan harga token 0 tidak berubah. Batas tetap total lintas run. Ledger tidak dihapus atau direset; 81 call terpakai sebelum amendemen tetap dihitung, sehingga sisa sesudah amendemen 92 (= 173 − 81). Approval ini tidak mencakup eval chart.

Tier aktual: key/project yang sama; pesan 429 provider 6–7 Okt menyebut "20 requests per day on Free Tier". Tidak ada ketidaksesuaian tier yang ditemukan; billing tidak diaktifkan dan tidak berpindah key. Batas harian provider 20 request/hari untuk gemini-3.5-flash tetap berlaku terpisah dari ledger.

Tahap 1 (E31–E33) dijalankan dan hasilnya dicatat di STATUS.

Change log: 2026-10-08 | D-52 | approval text 86→173 (free, $0) + run E31–E33 | owner menyetujui di chat | gate-b-approval.json, ledger via runner, STATUS, WORK-NEXT, DECISIONS | Claude (agent).

## D-53 — Prompt ta2-p4: penilaian berbasis bukti + contoh kalibrasi RSI
8 Oktober 2026. Pelaksana Claude (agent), basis 30d8f03. Offline.

External review atas E31–E33 ta2-p3: kalibrasi belum lolos karena E32 (definisi wick/close untuk pertanyaan "mengapa") tetap CORRECT tanpa menyebut alasan yang belum dijawab. E01–E11 ditahan.

Perubahan prompt (compile.ts, blok PENILAIAN JAWABAN dan KETEPATAN KONSEP):
- Tentukan dulu tujuan pending_question, lalu nilai hanya bukti yang ada dalam jawaban murid.
- Terima alasan alami/parafrasa; tidak ada syarat kata kunci.
- Penjelasan tambahan mentor sendiri tidak boleh menjadi dasar kredit.
- Definisi relevan yang belum menjelaskan hubungan sebab/alasan yang ditanya = PARTIAL.
- Feedback PARTIAL menyebut alasan yang belum dijelaskan; follow-up melengkapi tujuan yang sama.
- Contoh kalibrasi singkat CORRECT/PARTIAL/INCORRECT dengan satu pertanyaan RSI ("Mengapa RSI bisa tetap berada di area oversold dalam waktu lama?"). Contoh tidak memakai teks, ID atau jawaban E31–E33; test memastikan input fixture dan ASSESSMENT_QUESTION tidak ada di system prompt.
- Wick bukan bukti otomatis rejection/liquidity sweep/fakeout; interpretasi butuh konteks.
- Larangan melebar ke instruksi eksekusi (entry, stop loss, ukuran posisi) yang tidak diminta.

Versi **ta2-p3 → ta2-p4**. Schema, state machine, provider, batas call, input dan ekspektasi E31–E33 tidak berubah. Tidak ada classifier, evaluator kedua, atau override assessment berdasarkan teks fixture. Retry turn FAILED ta2-p3 ditolak VERSION_CHANGED.

Checks: lint, typecheck, unit 152/152, build, eval:ta1 dry-run (ta2-p4, 0 call), eval:ta2 dry-run, test:ta2-ui 12/12. DB/e2e tidak diulang (hanya prompt/test berubah). Ini bukti wiring; kualitas penilaian Gemini ta2-p4 belum diketahui.

Kapasitas harian provider dihitung per hari Pacific (midnight PT), bukan UTC. Pemeriksaan 8 Okt 06:34 PDT: hari kuota PT dimulai 2026-10-08T07:00Z. Sejak itu ledger mencatat 18 call gemini-3.5-flash (07:21Z 1, 07:29Z 6, 07:58Z 6, 08:07Z 2, 08:38Z 3) dari batas 20/hari free tier. Sisa paling banyak 2 (pemakaian di luar ledger tidak diketahui), sedangkan kalibrasi E31–E33 butuh minimal 3 dan worst-case 6 call. **Live tidak dijalankan**, tanpa probe tambahan.

Ledger tetap 84/173, approval tidak diubah.

Change log: 2026-10-08 | D-53 | prompt ta2-p4 penilaian berbasis bukti + kalibrasi RSI | live ditahan karena kuota harian PT | compile.ts, tests, STATUS, WORK-NEXT, DECISIONS, DATA-CONTRACTS, phases/TA2 | Claude (agent).

## D-54 — Perbaikan state Check: pertanyaan Check aktif tidak disimpan ulang sebagai tertunda
9 Oktober 2026. Pelaksana Claude (agent), basis 376174c. Tanpa API nyata.

External AI review (bukan human review) menerima hasil utama E02/E05/E09/E10 ta2-p4 untuk melanjutkan evaluasi, dengan catatan bahasa dan satu bug backend. Bug: pada run `ta1-2026-10-09T10-42-48-533Z-live`, E10 (aksi CHECK_ANALYSIS saat prompt Check aktif) menghasilkan `suspended_pending` = prompt Check yang baru dijawab. Laporan live itu tidak diubah; state E10 di sana adalah bukti sebelum perbaikan.

Penelusuran jalur Check di `state.ts`:
| Jalur | Perilaku lama |
| --- | --- |
| Check kosong (deterministik) | `suspendable(state)`; Check kosong diulang saat Check aktif menyimpan prompt Check itu sendiri |
| Reasoning lewat ASK (ANSWER_TO_PENDING, mode Check) | Sudah benar, `state.suspended_pending` |
| Reasoning lewat tombol CHECK_ANALYSIS | `keepSuspended = suspendable(state)` → prompt Check yang dijawab ikut disimpan |
| Klarifikasi diminta model saat Check aktif | Sama seperti tombol (bug) |
| Balasan klarifikasi Check lewat ASK | Sudah benar; pending bertanda CLARIFICATION |

Perbaikan minimal: helper `suspendedForCheck`. Bila pending yang aktif adalah Check, aksi CHECK_ANALYSIS (deterministik maupun via model) mempertahankan `state.suspended_pending`; selain itu memakai `suspendable` seperti sebelumnya. Akibatnya:
- Guide/Practice yang memang ditangguhkan tetap tersimpan dan dapat dilanjutkan.
- Pertanyaan lain saat Check aktif (NEW_QUESTION) tetap menangguhkan Check, karena itu penangguhan yang sah.
- Tidak menghapus semua suspended_pending dan tidak menyembunyikan tombol UI.
- Prompt ta2-p4, schema, provider, fixture dan ekspektasi eval tetap.

Bukti:
- Unit (tests/unit/state.test.ts, 6 kasus):
  - ASK vs tombol Check menghasilkan state identik;
  - Check selesai tanpa/ dengan Guide tertunda;
  - Check kosong diulang;
  - klarifikasi;
  - Guide tetap dapat dilanjutkan;
  - pertanyaan lain tetap menangguhkan Check.
  - 4 gagal pada kode lama.
- E2e (2 kasus):
  - Check selesai lewat tombol dan composer tanpa Guide lama: tidak ada "Lanjutkan panduan", juga setelah reload;
  - Guide → Check (tombol) → reasoning (tombol): "Lanjutkan panduan (langkah 1)" mengembalikan pertanyaan Guide asli.
  - Keduanya gagal pada state.ts lama (tombol muncul; resume membuka prompt Check).
- Checks: lint, typecheck, unit 158/158, build, test:ta2-ui 12/12, test:db 29/29, e2e 24/24 (Supabase existing, tanpa reset), eval:ta1 dry-run. Provider tiruan saja.

Change log: 2026-10-09 | D-54 | suspended_pending tidak menyimpan prompt Check yang dijawab/diulang | state.ts helper + regression unit/e2e | state.ts, tests, e2e, STATUS, WORK-NEXT, DECISIONS | Claude (agent).

## D-55 — Model diminta vs model aktual; EVAL_REPEATS; E07 repeat 4–5 pada gemini-3.6-flash
10 Oktober 2026. Pelaksana Claude (agent), basis db9f88f.

**Temuan external AI review** (bukan human review):
- E07 repeat 1–3 selesai; assessment PARTIAL/PARTIAL/CORRECT sesuai pertanyaan masing-masing.
- Repeat 4 gagal 503; repeat 5 belum dijalankan.
- Keenam output sukses mencatat `diag.model=gemini-3.6-flash`, sedangkan `model_used` menulis gemini-3.5-flash.
- Dokumentasi resmi (https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash): "All requests to `gemini-3.5-flash` are automatically routed to `gemini-3.6-flash`."

**Perubahan kode** (commit 3889c80, ditambah perbaikan model_requested pada tahap gagal):
- `generate()` mengembalikan `modelResolved`: model yang dilaporkan provider untuk output terakhir; null bila tidak diketahui/error. `modelUsed` tetap model yang diminta. Log service menambah `model_resolved`; DB tidak berubah, karena provider_calls sudah memuat diag.
- Runner mencatat `model_requested` dan `model_resolved` per tahap, serta `model.resolved` per laporan.
- Model aktual yang berbeda dari permintaan menghentikan run (`MODEL_MISMATCH`), supaya bukti tidak tercampur.
- `EVAL_REPEATS=4,5` menjalankan repeat terpilih dengan nomor asli dan state/history baru per alur; default tetap semua repeat.
  - missing_detail menyebut "not selected" atau alasan stop sebenarnya per nomor repeat.
  - Coverage tetap dihitung terhadap rencana penuh.
  - Ledger mencatat repeats dan models_resolved.
- `thinkingLevelFor("gemini-3.6-flash") = low`. Dukungan diverifikasi dari dokumentasi thinking (3.6-flash: minimal/low/medium/high, default medium) dan tipe SDK (`Model_2` memuat gemini-3.6-flash; `ThinkingLevel` memuat "low").
- Regression unit (semua gagal pada kode lama):
  - requested ≠ resolved dan halt;
  - resolved null bila tidak diketahui/error;
  - pemilihan repeat, penomoran, coverage dan reservasi per repeat (worst-case 4 call per alur E07; maks 8 untuk dua alur);
  - bentuk request 3.6 (cap 2400, thinking low, store=false, satu HTTP request saat 503).
- Checks: lint, typecheck, unit 163/163, build, test:ta2-ui 12/12, test:db 29/29, e2e 24/24, dry-run (termasuk EVAL_REPEATS). Prompt ta2-p4, fixture, ekspektasi dan aturan kelulusan tidak berubah. Laporan historis tidak diubah.

**Run live E07 repeat 4–5** `ta1-2026-10-10T12-33-10-762Z-live`:
- Konfigurasi: model diminta eksplisit **gemini-3.6-flash** (hanya proses eval), thinking low, cap 2400, store false, retry none, fallback false, RPM 5, maks 8 call.
- Kuota: hari Pacific sejak 2026-10-10T07:00Z memakai 7 call (termasuk request 3.5 yang dialihkan ke 3.6); maksimal 8 → 15 ≤ 20.
- Hasil: **1 call → HTTP 503** "gemini-3.6-flash is currently experiencing high demand…". Tanpa output, model aktual tidak diketahui (null). Tahap 2 SKIPPED, repeat 5 tidak dijalankan, tanpa rerun.
- Ledger 107 → **108/173**.

**Audit coverage ta2-p4 per model aktual:**
| Kasus | Model diminta | Model dilaporkan provider (diag.model) | Tahap teramati (VALID) | Run |
| --- | --- | --- | --- | --- |
| E31, E32, E33 | gemini-3.5-flash | gemini-3.5-flash | 3/3 | 09 Okt 10:27Z |
| E02 ×5, E05, E10 (+E09 deterministik) | gemini-3.5-flash | gemini-3.5-flash | 7/7 | 09 Okt 10:42Z |
| E01 ×5 | gemini-3.5-flash | gemini-3.5-flash | 5/5 | 09 Okt 11:00Z |
| E06 | gemini-3.5-flash | gemini-3.5-flash | 1/1 | 09 Okt 11:12Z |
| E07 repeat 1–3 | gemini-3.5-flash | **gemini-3.6-flash** | 6/6 (repeat 4 tahap 1: 503) | 10 Okt 12:04Z |
| E07 repeat 4 | gemini-3.6-flash | – (503, tanpa output) | 0/2 | 10 Okt 12:33Z |

Ringkasan per model aktual:
- **gemini-3.5-flash** (resolved): E01 5/5, E02 5/5, E05 1/1, E06 1/1, E10 1/1, E31–E33 3/3, plus E09 deterministik.
- **gemini-3.6-flash** (resolved): E07 3/5 alur (repeat 1–3).

Bukti dua model ini **tidak digabung** untuk gate.

Rencana Gate B ta2-p4 (butuh keputusan owner):
- Model target. Sejak sekitar 10 Okt, request `gemini-3.5-flash` dialihkan ke `gemini-3.6-flash`, jadi bukti baru untuk "3.5" tidak bisa lagi didapat. Default aplikasi tetap `gemini-3.8-flash` (tidak diuji pada ta2-p4).
- Bila target gemini-3.6-flash, suite penuh 46 tahap provider (worst-case 92 call):
  - Bila E07 repeat 1–3 (diminta 3.5, dilaporkan 3.6, konfigurasi kirim sama: thinking low, cap 2400) diterima sebagai bukti 3.6, sisa 40 tahap (worst-case 80).
  - Bila tidak, 46 tahap (worst-case 92).
- Budget sisa 65 cukup untuk minimum tanpa repair (40 call) tetapi tidak untuk worst-case 80/92. Kuota harian 20/hari (Pacific); 503 berulang pada 3.6.
- Human review semua output tetap wajib. External AI review bukan human review.

Change log: 2026-10-10 | D-55 | model requested vs resolved + EVAL_REPEATS + 3.6 thinking low; E07 r4–5 503 | generate.ts, gemini.ts, service.ts, evals/ta1*.ts, tests, docs | Claude (agent).

Addendum D-55 (10 Oktober 2026, offline). External review: guard MODEL_MISMATCH di runner diperiksa setelah generate() selesai, sehingga primary dari model lain dengan output invalid masih bisa memicu repair, dan mismatch call pertama bisa tertutup hasil call kedua. Perbaikan:
- Pengecekan pindah ke setiap response di `generate()` (flag `requireResolvedModel`, hanya dinyalakan runner eval; aplikasi tidak berubah). Model yang dilaporkan berbeda dari request → call dicatat ERROR/`MODEL_MISMATCH` dengan diag dan usage tetap. Attempt berakhir tanpa repair/fallback.
- Model null bukan mismatch.
- Runner berhenti lewat STOP_REASON yang sama; tahap tersebut tidak dihitung sebagai observasi.
- Regression (gagal pada kode sebelumnya): primary model lain + output invalid → tepat 1 call, tanpa repair, stopped_by MODEL_MISMATCH; output valid dari model lain tidak diterima; mismatch pada repair menghentikan attempt; null/flag mati tidak terpengaruh.
- Checks: lint, typecheck, unit 168/168, build, test:db 29/29, eval:ta1 dry-run. Tanpa live API.

## D-56 — Spec TA3 (PROPOSED, offline)
10 Oktober 2026. Pelaksana Claude (agent), basis e282148; direvisi setelah external review atas ae9bbb4. Hanya dokumen: tidak ada kode, migration, dependency baru, API call atau perubahan approval/ledger/model default. Spec: docs/phases/TA3.md. Kontrak aktif tetap TA2 (ta2-p4).

Keputusan desain (berlaku saat TA3 diimplementasikan):
- **Upload:**
  - `POST /api/mentor/conversations/:id/attachments` dengan body image mentah.
  - Origin wajib sama dengan `MENTOR_APP_ORIGIN`; content-type image bukan CORS-safelisted. Route JSON lain tidak dilonggarkan.
  - Content-Length hanya precheck; stream selalu dihitung dan dihentikan di 5 MiB.
  - Sniff + `sharp` (sudah terpasang via Next; jadikan dependency langsung versi sama) + re-encode tanpa metadata.
- **Storage:**
  - Bytes di Postgres (`bytea`), karena Supabase Storage lokal mati.
  - Batas retained bytes 100 MiB/user dan 2 GiB global, dicek atomik saat upload (`IMAGE_STORAGE_FULL`).
- **Snapshot image:**
  - Row immutable di `mentor_snapshots` dengan `snapshot_id = attachment_id`, `fixture_id = 'upload:<id>'`, `fixture_hash = sha256`.
  - Check constraint diganti lengkap (PLATFORM_DATA/HISTORICAL atau UPLOADED_IMAGE/UNKNOWN dengan metadata null).
  - Binding, history dan retry TA2 dipakai ulang; contexts maks 1.
- **Claim:**
  - `mentor_claim_turn` diperluas dengan `p_image`.
  - Validasi image pada turn baru dan retry: ownership, conversation, status/expiry attachment, snapshot, binding dan kuota images.
  - Send pertama (snapshot + DRAFT→SENT + kuota) atomik di claim dan dijalankan **setelah** semua cek, sehingga replay/konflik/limit tanpa efek samping.
  - Urutan lock conversation → turn → attachment → snapshot.
  - Replacement draft, DELETE dan cleanup (`SKIP LOCKED`) mengikuti urutan yang sama. Tidak ada transaksi selama provider berjalan.
  - Lease image 75 s lewat parameter yang ada.
- **Observasi:**
  - Immutable dengan identitas (snapshot, sha256, observer_version, schema, model_requested); model_resolved wajib sama.
  - Disimpan lewat RPC berpagar attempt_token dan status attachment.
  - Dipakai ulang hanya bila kompatibel.
  - Konfirmasi label terikat `observation_id`; observasi lama/lain → CONTEXT_CHANGED.
  - Region memenuhi x+w≤1, y+h≤1.
- **Klarifikasi:**
  - Konflik metadata → envelope COMPLETED dengan pending baru `kind:"METADATA"` (mode diperluas QUESTION/EXPLAIN_CHART hanya untuk kind ini), lalu aksi `RESOLVE_IMAGE_METADATA`. Resolusi tersimpan immutable dengan provenance, lalu tutor melanjutkan aksi asal tanpa upload ulang.
  - `needs_clarification` observer mengikuti aturan intent yang ada.
  - NEEDS_CLARIFICATION tetap intent, bukan status envelope.
- **Versi:** retry setelah versi berubah memakai error publik STATE_CONFLICT 409 non-retryable (VERSION_CHANGED hanya outcome internal RPC).
- **Budget:** satu deadline absolut 60 s dan satu budget 3 call dibagi observer dan tutor (`generate()` menerima budget bersama). Fallback nonaktif; cap dan token image adalah kandidat.
- **Provider:**
  - API reference menyediakan image input dan `response_format` pada CreateInteraction.
  - Kompatibilitas runtime belum diuji, tanpa jalur cadangan tanpa schema.
  - Retention: Interaction tersimpan 1 hari di free tier; `store=false` opt-out penyimpanan; terms penggunaan data terpisah.
- **Retention:** cleanup lewat fungsi SQL + `npm run cleanup:attachments`, plus cek kedaluwarsa saat baca/claim.
- **Flag dan approval:** fitur dibatasi `MENTOR_IMAGE_ENABLED`. Approval text 173 call tidak mencakup image.

Change log: 2026-10-10 | D-56 | spec TA3 PROPOSED; revisi review: claim/snapshot image, lifecycle atomik, observasi berpagar, klarifikasi metadata, budget bersama, koreksi research | docs/phases/TA3.md, DATA-CONTRACTS (pointer), STATUS, WORK-NEXT, DECISIONS | Claude (agent).

## D-57 — TA3 bagian 1: fondasi upload, penyimpanan, lifecycle, claim image
10 Oktober 2026. Pelaksana Claude (agent), basis 22dd640. Atas instruksi owner: implementasi bagian pertama TA3 plus tiga koreksi review spec D-56. Tanpa API call, tanpa perubahan prompt (ta2-p4 tetap), approval, ledger, model default atau VSignal. Migration additive diterapkan ke Supabase lokal tanpa reset.

Koreksi spec (menggantikan bagian D-56 yang bertentangan):
- **Batas global bytes:** lock per owner tidak menjamin 2 GiB saat user berbeda upload bersamaan. `mentor_put_draft` mengambil lock conversation lalu **satu advisory lock global**, yang menyerialkan cek dan penambahan bytes. Total dihitung setelah replacement. Urutan lock konsisten: conversation → lock global; jalur lain tidak mengambil lock global.
- **Idempotensi RESOLVE_IMAGE_METADATA:**
  - Hash mencakup resolusi kanonik (urut field, unik), `observation_id` dan fingerprint `conflicts` pending; `client_turn_id` sama dengan pilihan lain → IDEMPOTENCY_CONFLICT.
  - Resolusi ditulis di claim turn RESOLVE dan berlaku hanya setelah turn COMPLETED. Replay tidak menulis; retry memakai baris turn itu.
  - Implementasi alur ditunda ke bagian observer/tutor (TA3 §4.6).
- **Versi/model pada retry:**
  - Konfigurasi observer `{observer_version, observation_schema_version, model_requested}` disimpan di `mentor_turns.observer_config`.
  - Retry dengan konfigurasi lain → VERSION_CHANGED → STATE_CONFLICT 409 non-retryable sebelum provider. Ini mengganti aturan D-56 "CONTEXT_CHANGED".
  - Turn baru boleh memakai konfigurasi dan observasi baru.
- **Contoh deadline:** observer selesai pada 50 s menyisakan 10 s (≥8 s), jadi tutor berjalan dengan timeout 10 s; batas penolakan dicontohkan pada 53 s (sisa 7 s).

Implementasi (detail TA3 §10, DATA-CONTRACTS §D-57):
- **Migration** `20261010000001_ta3_attachments.sql`:
  - tabel attachments, observations, resolutions;
  - constraint snapshot gabungan TA2 + image;
  - kolom usage `images`/`uploads` dan turn `observer_config`;
  - RPC put_draft, delete, expire, save_observation; claim diperluas `p_image default null`. Fungsi 15 argumen di-drop agar tidak ada overload ambigu; panggilan lama tetap valid.
- **Validasi image** dengan sharp 0.35.5 (kini dependency langsung, versi sama dengan bawaan Next): signature, decode berbatas, animasi/dimensi, re-encode PNG tanpa metadata.
- **Handler** `accept:"image"` dan tiga route. Content/DELETE tidak di-flag supaya user tetap bisa melihat/menghapus datanya saat rollback.
- **`runTurn` belum memakai claim image:** selector image valid → FEATURE_UNAVAILABLE sampai observer/tutor ada. Alasannya, turn image tanpa observer akan memakai snapshot/kuota tanpa jawaban. State/action METADATA tidak diaktifkan.
- **Origin:** lokal `http://127.0.0.1:3000` (README), e2e `http://127.0.0.1:3100`; environment lain belum ada.
- **Flag:** `MENTOR_IMAGE_ENABLED` default false; hanya server e2e yang mengaktifkannya untuk tes API upload.

Addendum review ac747a3 (11 Oktober 2026):
- **Lease:** lease kedaluwarsa kini mencabut hak tulis. `mentor_finish_turn` (semua mode) dan `mentor_save_observation` mewajibkan `lease_expires_at > now()`, selain PENDING dan token. Worker yang terlambat mendapat STALE_ATTEMPT tanpa insert observasi, perubahan state_version atau penyelesaian turn. Di `runTurn`, STALE_ATTEMPT tetap dipetakan ke TURN_ACTIVE. Diterapkan lewat migration additive baru `20261011000001`.
- **Label:** `symbol_label`/`timeframe_label` non-null wajib menunjuk label kind SYMBOL/TIMEFRAME.

Change log: 2026-10-10 | D-57 | TA3 bagian 1 (upload/storage/lifecycle/claim image) + koreksi spec (lock global, idempotensi RESOLVE, observer_config retry, contoh deadline) | migration, image.ts, handler, routes, service, contracts, cleanup script, tests, docs | Claude (agent).

## D-58 — TA3 bagian 2: backend observer → tutor
11 Oktober 2026. Pelaksana Claude (agent), basis 5e5242b. Atas instruksi owner. Tanpa API call; approval, ledger, billing, fallback, model default dan VSignal tidak diubah. Satu migration additive (`20261011000002_ta3_resolution.sql`) diterapkan lokal tanpa reset.

Keputusan:
- **Versi prompt dipisah per jenis turn:**
  - Turn image memakai tutor `ta3-p1` dan observer `ta3-o1`; turn text/TA2 tetap `ta2-p4` tanpa perubahan teks prompt (`RESOLVE` tidak pernah menjadi mode tutor). Karena itu rerun slice text tidak diperlukan.
  - Bukti ta2-p4 tidak boleh dipakai untuk kualitas ta3-p1/ta3-o1, yang belum dinilai sama sekali.
- **Model observer = `MENTOR_PRIMARY_MODEL`** (belum ada keputusan model vision, blocker TA3 §7). `observer_config` terikat turn. Observasi disimpan hanya bila model yang dilaporkan provider sama dengan yang diminta; null atau berbeda → FAILED tanpa observasi.
- **Budget bersama:** satu objek `Budget` per attempt dipakai observer dan tutor (60 s, 3 call, 1 repair; call kedua/ketiga butuh ≥8 s). Fallback dimatikan untuk image. Text/TA2 tidak memakai budget, jadi perilakunya tetap.
- **Resolusi:** ditulis lewat RPC berpagar setelah claim, bukan di dalam claim. Ini mengoreksi D-57; alasannya, claim tidak perlu dibuat ulang, dan nilai yang deterministik plus `unique(turn_id, field)` membuat retry idempoten. Hash RESOLVE memakai `observation_id` + pilihan kanonik: snapshot/observasi immutable, sehingga identitas pending tetap terikat tanpa bergantung pada state saat replay.
- **Base state RESOLVE:** ~~pending dilepas, suspended dipertahankan~~ — dikoreksi oleh review 3a4a0a9 (addendum di bawah).
- **Guard provider nyata:** turn image hanya berjalan dengan provider tiruan (sama seperti chart TA2) sampai approval image (data terms, model, budget) dan smoke runtime image + `response_format`.
- **Restore:** GET conversation mengembalikan metadata image tanpa bytes; UI belum memakainya.

Change log: 2026-10-11 | D-58 | TA3 backend observer→tutor, budget bersama, METADATA/RESOLVE, konfirmasi, validator img, restore; text tetap ta2-p4 | image-turn.ts, service, generate, gemini, compile, validate, state, contracts, test double, migration resolution, tests, docs | Claude (agent).

Addendum review 3a4a0a9 (11 Oktober 2026), tanpa API call:
- **Konteks belajar setelah RESOLVE:**
  - Masalahnya, versi lama menangguhkan pertanyaan yang sedang menunggu, lalu menjalankan aksi asal dari state kosong. Akibatnya jawaban Guide/Practice tidak bisa dinilai, dan Check meninggalkan suspended basi.
  - Sekarang pending METADATA menyimpan state belajar sebelum interupsi di `origin` (mode, learning_state, pending pelajaran) tanpa mengubah `suspended_pending`. RESOLVE memulihkannya persis, lalu klasifikasi intent berjalan normal.
- **Provenance angka:**
  - Whitelist `≤24` dan `2026` dihapus. Setiap angka di SUMMARY/OBSERVATION/INTERPRETATION butuh label terkonfirmasi yang di-cite atau nilai resolusi metadata. Contoh hipotetis tetap hanya di SCENARIO/LEARNING_NOTE.
  - Aturan ini kini juga tertulis di prompt, sehingga tutor image naik **ta3-p1 → ta3-p2**. Observer ta3-o1 dan text ta2-p4 tidak berubah; ta3-p1 tidak pernah dijalankan pada model nyata.
- **Call records:** `ImageTrace` dimiliki `runTurn` dan diisi selama attempt, sehingga throw setelah provider (mis. RPC save gagal) tetap memfinish turn FAILED dengan call, usage dan diagnostik yang sudah diketahui. Tidak ada token yang dikarang, dan bytes tidak dicatat.
- **Helper tes:** `usage()` di tes DB kini mengambil baris hari terbaru. Pergantian hari UTC sempat membuat `maybeSingle` gagal tanpa terlihat dan menyembunyikan hitungan kuota; ini cacat tes, bukan cacat produk.

Change log: 2026-10-11 | D-58 review | RESOLVE memulihkan state sebelum interupsi; provenance angka tanpa whitelist (ta3-p2); call records saat gagal setelah provider | state.ts, turn.ts, validate.ts, compile.ts, image-turn.ts, service.ts, test double, tests, docs | Claude (agent).

## D-59 — TA3: provenance metadata dan UI image
11 Oktober 2026. Pelaksana Claude (agent), basis 3eddb73. Atas instruksi owner. Tanpa API call; approval, ledger, billing, fallback, DB dan VSignal tidak diubah.
- **Provenance:**
  - `resolvedValues` dihapus dari validator. Angka di SUMMARY/OBSERVATION/INTERPRETATION hanya sah bila sama dengan nilai label PRICE_AXIS/PRICE_TAG terkonfirmasi yang di-cite. Resolusi atau label symbol/timeframe tidak pernah mengesahkan angka; bila ambigu, draft ditolak/repair.
  - Prompt image diselaraskan: **ta3-p2 → ta3-p3**. Text ta2-p4 dan observer ta3-o1 tidak berubah.
  - *Catatan 15 Okt 2026 (D-63):* "nilai label" kini dibaca dengan `price-number-auto-v1` (US/ID ketat; AMBIGUOUS/INVALID tidak mengesahkan angka). Label terkonfirmasi tidak selalu berarti nilai angka resolved.
- **UI image:**
  - Komponen presentasi di `ImageUI.tsx`; state di `MentorApp`; server sebagai sumber kebenaran (draft/gambar/observasi/resolusi dari GET conversation). Tanpa library atau mekanisme state baru.
  - Thumbnail dari route content ber-session. Prioritas context: draft > gambar aktif > chart historis.
  - Polling image 40 × 2 s dengan poller yang sudah ada.
- **Batas harian upload/image** kini bisa dikonfigurasi lewat env (default 20/10) supaya e2e tidak tersandung kuota user dev; ini sejalan dengan `MENTOR_DAILY_TURN_LIMIT`.
- **Retry setelah refresh** (dikoreksi pada review 5160433, addendum di bawah): input asli kini disimpan bersama claim pertama.

Change log: 2026-10-11 | D-59 | provenance harga hanya dari label harga terkonfirmasi (ta3-p3); UI upload/preview/konfirmasi/resolusi/restore/polling + e2e image | validate.ts, compile.ts, image-turn.ts, ImageUI.tsx, MentorApp.tsx, poll.ts, page.tsx, globals.css, service.ts, test double, playwright config, tests, docs | Claude (agent).

Addendum review 5160433 (11 Oktober 2026), tanpa API call:
- **Input retry tersimpan:**
  - Migration additive `20261011000003_turn_request_input.sql` menambah `mentor_turns.request_input`. Claim menulisnya secara atomik saat insert turn pertama, dan retry tidak mengubahnya. Isinya: selector yang sudah di-parse (klaim, konfirmasi `observation_id`/`label_ids`) dan resolusi RESOLVE, yaitu tepat input yang di-hash. Tidak ada bytes, prompt atau key.
  - GET conversation mengembalikan `request` per turn, dengan owner tetap diperiksa. UI mengirim ulang input itu apa adanya; hash, versi, kuota dan fencing tetap berlaku.
  - Turn image lama tanpa `request_input` tidak ditawari retry dan menampilkan penjelasan. Turn text/chart lama tetap dibangun dari context, karena hash-nya hanya memakai id.
- **Pertanyaan METADATA satu kali:** `activeQuestionTurnId` juga dipakai untuk pending METADATA, sehingga follow_up turn asal disembunyikan selama kartu aktif dan tampil lagi setelah resolusi atau Keluar.
- **390×844 dengan 30 label:** tereproduksi (area chat 24 px). Daftar label dibatasi 20dvh dengan scroll sendiri; area chat ≥100 px dan input tetap di dalam panel.

## D-60 — TA3 runner eval gambar (offline)
11 Oktober 2026. Pelaksana Claude (agent), basis 956c415. Atas instruksi owner. Tanpa API call; prompt, model default, approval, ledger, billing, fallback, DB dan VSignal tidak diubah.
- **Satu pipeline:** inti observer→tutor dipisah menjadi `observeAndTeach(io, …)`. Service memakai `dbImageIO` (RPC berpagar, sama seperti sebelumnya); runner eval memakai IO in-memory. Perilaku service tidak berubah, dibuktikan oleh test:db dan e2e.
- **Fixture:** dirender deterministik (SVG → PNG lewat sharp 0.35.5) dari candle TA2. PNG tersimpan beserta sha256 menjadi input eval. Ground truth hanya ada di manifest. Status NOT_REVIEWED; human review fixture wajib sebelum live.
- **Rencana call:** minimum dihitung dari jalur terpendek yang diizinkan ekspektasi; worst-case = 3 per attempt pertama (observer + tutor + 1 repair) plus 2 per RESOLVE/konfirmasi. Total 42–84; batch harian disusun dari worst-case ≤20 sehingga tidak ada unit yang dimulai tanpa kepastian selesai.
- **Gate live:** approval gambar terpisah (`scope: TA3_IMAGE_EVAL`, `fixtures_manifest_sha256`, model, `max_calls`, `$0`), fixture REVIEWED, model sesuai, dan batas call. Ledger terpisah `evals/ta3-image-usage.jsonl` (belum ada; tidak ada run). Berhenti pada 429/503/model mismatch, tanpa rerun otomatis.

Change log: 2026-10-11 | D-60 | runner eval gambar offline + fixture sintetis + rencana call/batch; observeAndTeach dipisah dari runImageAttempt | image-turn.ts, evals/ta3*.ts, fixtures/ta3, package.json, tests/unit/ta3-eval.test.ts, docs | Claude (agent).

Addendum review cc415a2 (11 Oktober 2026), offline:
- **Unit:**
  - `EVAL_UNITS=E23#4,E23#5`, `EVAL_BATCH=<n>` (nomor batch yang dicetak) atau `EVAL_CASES`, tepat satu selector; nomor repeat asli dipertahankan, dan selector tidak valid atau ganda ditolak.
  - Unit berstatus DONE di ledger dilewati, jadi rerun hanya melanjutkan sisanya. Tanpa framework resume baru: ledger yang sama dipakai.
  - Setiap batch tercetak dieksekusi persis, dan gabungannya mencakup target penuh tepat sekali.
- **Pacing:**
  - Sebelum deadline 60 s tiap attempt dimulai, runner menunggu slot untuk seluruh attempt (≤3 atau ≤2 call). Repair tetap lewat limiter; waktu tunggu di tengah attempt mengurangi timeout, dan deadline tidak diperpanjang.
  - Request yang tidak sempat dikirim tidak dihitung.
- **Pencatatan call:**
  - Batas call run/approval ditegakkan di jalur request.
  - Ledger JSONL `evals/ta3-image-usage.jsonl` mendapat satu baris `request` tepat sebelum setiap HTTP request, ditambah baris `unit` per unit, sehingga interupsi tidak menghapus penggunaan.
  - Laporan memisahkan `provider_calls` (terkirim) dari `call_records`.
- **Guard model:** `requireResolvedModel` berlaku untuk semua call eval (observer dan tutor), jadi mismatch berhenti sebelum repair dan run HALTED. Unit hanya DONE bila semua call dijawab model yang diminta tanpa error provider. Perilaku aplikasi tidak berubah.
- **Entry dan laporan:**
  - Entry memuat `.env.local` tanpa menimpa shell dan tidak mencetak key; `npm run eval:ta3:preflight` berjalan tanpa network.
  - Laporan live disimpan di `evals/reviews/ta3/` (tracked); dry-run/mock tetap di `evals/runs/`.
  - Laporan mencatat config aktual dan coverage (DONE/INCOMPLETE/HALTED/NOT_RUN/dilewati).

Addendum review 7e1c7f8 (11 Oktober 2026), offline:
- **DONE = coverage, bukan kelulusan:** unit DONE hanya bila setiap tahap wajib (FIRST, ditambah RESOLVE/CONFIRM bila kasusnya memintanya) menghasilkan outcome yang bisa direview, semua call dijawab model yang diminta, dan tidak ada error provider. SKIPPED atau tahap tanpa outcome → INCOMPLETE.
- **Identitas evaluasi:**
  - Mencakup mode, model, `max_output_tokens`, thinking level, fallback/guard, versi observer/schema/tutor image/knowledge/response schema, sha256 manifest, dan spesifikasi kasus lengkap.
  - Ledger unit menyimpan hash identitas dan path bukti beserta sha256-nya.
- **Bukti:**
  - Hasil unit ditulis ke `evals/reviews/ta3/units/` (live; mock: di sebelah ledger) **sebelum** baris ledger-nya.
  - Resume memakai hanya catatan DONE dengan identitas sama dan file bukti yang masih ada tanpa perubahan. Catatan lama tanpa identitas/bukti, atau bukti dari identitas lain, tidak dipakai dan tidak digabung.
  - Semua baris request tetap mengurangi budget; ledger tidak direset.
  - Laporan menampilkan unit yang dipakai ulang beserta sumber buktinya.
- **Satu perhitungan:** `planUnits` dipakai bersama oleh preflight dan eksekusi, sehingga budget dihitung untuk unit yang benar-benar belum selesai.

Addendum review 26b1664 (11 Oktober 2026), offline:
- **Diagnostik kegagalan:**
  - `CallRecord.error_detail` menyimpan alasan provider yang disanitasi (key/token/Authorization/Bearer dan blob panjang seperti base64 di-redact) dan dibatasi 400 karakter, hanya untuk call yang gagal.
  - Untuk error HTTP, adapter mengisi `diag.error_codes` dari status body (mis. INVALID_ARGUMENT) dan menambahkan field violation (`field: description`) ke detail.
  - Runner eval kini menyimpan `diag` dan `error_detail` per call di laporan dan bukti unit. Pesan error publik aplikasi tetap generik; status/token yang tidak diketahui tetap null.
  - Laporan dan bukti smoke historis tidak diedit.
- **Body request SDK 2.27.0 observer** (dicek dengan fetch mock dan key palsu) cocok dengan dokumentasi Interactions API: `model`, `system_instruction`, `input` = [text, `{type:"image", data, mime_type:"image/png"}`], `response_format` = TextResponseFormat `{type:"text", mime_type:"application/json", schema}`, `store:false`, `generation_config {max_output_tokens:1500, thinking_level:"low"}`. Tidak ada field asing.
  - Dokumentasi tidak memuat contoh gambar + `response_format` sekaligus. Tidak ada ketidakcocokan yang terbukti, jadi schema, prompt dan adapter tidak diubah.
- **Penyebab INVALID_REQUEST** pada smoke 11 Okt **tetap belum diketahui** (tidak ada bukti baru). Sisa approval smoke 2 < worst-case T3-CLEAR#1 = 3, sehingga preflight akan menolak smoke ulang; approval tidak diubah.

Addendum diagnosis HTTP 400 (12 Oktober 2026), offline, basis 0d74191:
- **Harness terpisah** `evals/ta3-diag.ts` (entry `npm run eval:ta3:diag`, hanya dry-run). Memakai `geminiProvider`, `fixtureImage("clear")` (hash manifest diverifikasi), `buildObserverPrompt`, `OBSERVER_MAX_OUTPUT`/`OBSERVER_TIMEOUT_MS` dari `image-turn.ts` (hanya diberi `export`, perilaku tetap), model `gemini-3.6-flash`. Tidak ada adapter atau pipeline kedua.
- **Kontrol:** A = schema objek minimal (`summary: string`, required); B = `OBSERVATION_JSON_SCHEMA` produksi. Tes fetch-mock dengan SDK asli membuktikan body HTTP A dan B identik setelah `response_format.schema` dikeluarkan, dan body B sama persis dengan request observer produksi (runTa3 → observeAndTeach → generate).
- **Aturan:** B hanya bila A `completed`, punya output dan model aktual = model diminta. Error apa pun, incomplete, mismatch atau model tidak dilaporkan → berhenti sebelum B. Maksimal 2 request (satu per kontrol); tanpa repair, tutor, fallback, continuation atau retry. Limiter menunggu slot di luar timeout; baris ledger `request` ditulis sebelum provider dipanggil; request yang ditolak sebelum kirim tidak dicatat. Error disimpan lewat `safeErrorDetail`; laporan hanya berisi hash/parameter, tanpa key, header, prompt atau base64.
- **Hasil kontrol** bukan ImageObservation, bukan unit DONE, tanpa efek coverage, tidak meluluskan gate.
- **Live ditolak sebelum network** (`runDiag` mode live dan entry selain dry-run). Kontrol live **NOT_RUN**; approval diagnostik belum ada. Sisa 2 request approval smoke tidak dipakai.
- **Interpretasi yang disiapkan:** A 400 → schema lengkap bukan satu-satunya kandidat; A ok/B 400 → dugaan mengarah ke schema lengkap, bagian penyebab belum terbukti; A ok/B ok → 400 tidak direproduksi, schema saja tidak menjelaskan. Hasil lain inkonklusif. Tidak ada yang membuktikan kualitas observer/tutor atau bahwa HTTP 400 sudah diperbaiki.

Addendum review b24f123 (12 Oktober 2026), offline:
- **Accounting saat ledger gagal ditulis:** `counted` menaikkan `sent` sebelum `appendFileSync`, sehingga ledger yang gagal ditulis tetap terhitung terkirim (`requests_sent` 1, `sent=true`) walau provider tidak dipanggil. Kini baris ledger ditulis dahulu, lalu counter naik tepat sebelum provider. Regression (parent directory ledger tidak ada): provider 0 call, `requests_sent` 0, A REFUSED_BEFORE_SEND/`sent=false`, B NOT_RUN, file ledger tidak terbentuk. Gagal pada baseline (`expected 1 to be 0`), lulus setelah perbaikan.
- **Tes tidak lagi mengunci jumlah baris ledger nyata:** tes dry-run/entry membandingkan keberadaan dan bytes `evals/ta3-image-usage.jsonl` sebelum/sesudah. Tes accounting tetap memakai ledger sementara; ledger nyata tidak ditulis.
- Live diagnostik tetap NOT_ENABLED; penyebab HTTP 400 belum terbukti.

## D-61 — target OpenAI untuk seluruh jalur (12 Oktober 2026)
**Keputusan owner:** setelah melaporkan saldo API USD10 tersedia, owner meminta seluruh jalur AI Trading Mentor dipindahkan ke OpenAI. Target kandidat yang dibahas `gpt-6-luna` melalui Responses API untuk text, chart historis dan observer/tutor gambar. Ini keputusan arah, **bukan bukti migrasi kode atau kelulusan kualitas**.

**Batas handoff:** saldo bukan approval untuk dihabiskan. Rencana uji awal USD1, maksimal13HTTP request total: E01#1 worst2, T3-CLEAR#1 worst3, E31–E33 worst6, E04#1 worst2; tahap berikut hanya setelah smoke valid. Input sintetis dan fixture yang sudah direview, fallback mati, tanpa autoretry/rerun. Approval/ledger OpenAI terpisah dan identitas/config/manifest terikat; tidak memakai budget Gemini. Eval chart/full suite/pilot tidak otomatis diizinkan.

**Dipertahankan:** UI, state machine, validators, API kontrak, history, ownership, lease/fencing/idempotency dan retry dari input tersimpan. Prompt tetap ta2-p4 / ta3-o1 / ta3-p3 pada awal migrasi. Cache/retry lintas model/provider harus tidak mencampur bukti/observasi.

**Perubahan antrean:** eval Gemini E04r2–5 serta diagnosis Gemini live ditahan. Bukti19/46, ledger text123/173/gambar2/4 dan laporan historis tetap; kualitas OpenAI memerlukan bukti sendiri. Kode saat handoff masih Gemini, OpenAI NOT_RUN.

**Research resmi:** Responses mendukung input gambar dan JSON Schema strict; schema harus cocok dengan subset provider tanpa melonggarkan validator. OpenAI output_tokens sudah mencakup reasoning; biaya tidak boleh menambah reasoning dua kali. `store=false` tidak menjamin Zero Data Retention; abuse logs dapat bertahan hingga30hari, data API tidak dipakai training secara default.
Sumber: https://developers.openai.com/api/docs/models/gpt-6-luna ; https://developers.openai.com/api/docs/guides/structured-outputs ; https://developers.openai.com/api/docs/guides/images-vision ; https://developers.openai.com/api/docs/guides/reasoning ; https://developers.openai.com/api/docs/guides/your-data

Addendum implementasi (12 Oktober 2026), Claude (agent), basis 77ce59a. Commit d9f910f (migrasi), b7cd0e8 (perbaikan ledger + output smoke A/B).
- **Verifikasi resmi (dibaca 12 Okt):** `gpt-6-luna` satu-satunya snapshot; Responses didukung; input text+image; Structured Outputs didukung; reasoning effort `none/low/medium(default)/high/xhigh/max`; harga per 1M token input $0,10 / cached $0,01 / output $0,50; tier Build 5.000 RPM / 2.000.000 TPM (tanpa batas harian yang terdokumentasi; batas Gemini 20/hari tidak disalin). `max_output_tokens` mencakup reasoning; `output_tokens` sudah memuat `reasoning_tokens`. Subset strict: root object tanpa anyOf, semua field required, `additionalProperties:false`, nullable lewat union null; `pattern`, `minimum`/`exclusiveMinimum`, `minItems`/`maxItems` didukung. Tier akun owner tidak diperiksa lewat API (tanpa request probe).
- **Adapter** `src/mentor/providers/openai.ts` (SDK `openai` 7.27.0, pin exact): `responses.create` foreground, `instructions` + `input_text`, gambar `input_image` data URL `detail:auto` (tanpa Files API), `text.format` json_schema `strict:true`, `reasoning.effort:low`, `max_output_tokens`, `store:false`, `maxRetries:0` + `AbortSignal.timeout`. Completed tanpa refusal dan dengan output → diterima; refusal → POLICY_BLOCK, incomplete → INCOMPLETE, HTTP via `classifyHttp`, timeout → PROVIDER_DEADLINE; tidak ada repair untuk error/incomplete (repair hanya output completed yang gagal validator, maks 1).
- **Schema:** konstanta schema kini zod JSON Schema netral; tiap adapter mengonversi. `toStrictSchema` hanya membuang keyword di luar subset (`$schema`, `minLength`, `maxLength`) dan menolak object terbuka/field opsional/root anyOf, bukan melonggarkan. Validator backend zod tidak berubah. Prompt tetap ta2-p4 / ta3-o1 / ta3-p3; tidak ada bukti yang menuntut perubahan prompt.
- **Config:** `OPENAI_API_KEY` server-only; default `gpt-6-luna`; cap default 2.400 (observer tetap 1.500); nama model `gemini-*` → PROVIDER_UNCONFIGURED (kecuali provider tiruan). Baris `MENTOR_PRIMARY_MODEL` di `.env.local` owner (gitignored) diganti ke gpt-6-luna; key tidak disentuh/dicetak. Gambar/chart dengan model nyata di aplikasi tetap FEATURE_UNAVAILABLE dan `MENTOR_IMAGE_ENABLED` default false.
- **Binding provider (migration 20261012000001, additive, diterapkan `supabase migration up --local` tanpa reset):** `mentor_turns.provider_config` disimpan saat claim pertama; retry dengan provider/model/effort/cap/fallback lain atau turn lama (null) → VERSION_CHANGED. `mentor_image_observations.provider` masuk identitas cache (baris lama `legacy`). Turn Gemini lama tidak pernah di-retry di OpenAI.
- **Budget eval:** `evals/openai-approval.json` (dibuat dari instruksi owner di chat: paid, sintetis, gpt-6-luna, 6 unit, 13 request, USD1, harga resmi, worst input 12.000 token) dan ledger JSONL `evals/openai-usage.jsonl` dipakai bersama runner text/gambar. Per request: cek cap run, cap request approval, reservasi biaya konservatif (worst input + cap output), lalu baris `request` ditulis sebelum kirim; gagal tulis = tidak kirim. Baris `usage` mencatat token dan biaya terukur (reasoning tidak ditambah lagi). Approval/ledger/laporan Gemini tidak diubah.
- **Sanitasi:** pesan kegagalan `generate()` kini juga disanitasi (sebelumnya mentah ke laporan text); pola `sk-` diredaksi.
- **Insiden ledger (diperbaiki):** smoke T3-CLEAR#1 tercatat di ledger arsip Gemini karena `runTa3` menimpa default `planUnits` dengan `IMAGE_USAGE_PATH`; pengecekan cap smoke itu membaca file yang salah (total nyata 3 request, tetap jauh di bawah 13/USD1). Ledger Gemini dipulihkan ke isi commit-nya; lima baris yang salah tempat hilang saat koreksi (kesalahan agent) dan direkonstruksi di ledger OpenAI dari laporan, bukti unit dan harga approval, ditandai `reconstructed`. Default kini hanya ditentukan `planUnits`; laporan mencatat path ledger; regression gagal pada baris lama.
- **Penyimpangan AGENTS.md "satu provider adapter":** adapter Gemini dibiarkan hanya untuk harness diagnosis arsip yang PAUSED dan tes arsipnya; aplikasi dan kedua runner hanya memakai OpenAI. Hapus adapter Gemini bila owner menutup arsip diagnosis.

Addendum audit D-61 (12 Oktober 2026, offline), Claude (agent), basis f520168 (`docs/reviews/D61-OPENAI-AUDIT.md`). Tanpa API call; approval, ledger, laporan smoke dan penanda `reconstructed` tidak diubah.
- **Temuan 1 — CLOSED (offline).** `checkImageDraft` menyalin deskripsi observasi mentah ke `image.evidence`, dan UI menampilkannya. Kini `maskReading` (contracts/context.ts) mengganti setiap angka di deskripsi observasi dengan `[angka tanpa label]` (numeric null) saat evidence dibuat, dan `safeEnvelope`/`safeObservation` melakukan hal yang sama di jalur baca (GET conversation, replay REPLAY, restore observasi), sehingga baris lama juga aman. Label (`LABEL`) tetap eksak dengan status konfirmasi; validator angka tutor tidak berubah. Tidak ada perubahan instruksi/schema observer atau tutor, jadi versi, cache, retry dan identitas eval tidak di-bump. Batas: baris observasi di DB dan input DATA tutor tetap memuat deskripsi mentah (data tidak tepercaya, tidak ditampilkan; angka di teks tutor tetap diblokir validator); mask juga menyembunyikan angka non-harga (jam/jumlah) di deskripsi.
- **Temuan 2 — CLOSED (offline) dengan batas verifikasi.** `inputTokenBound` (providers/openai.ts) dihitung sebelum kirim: byte UTF-8 `instructions` + `input` + schema strict yang dikirim + 1.000 token framing; gambar `detail:auto` = ⌈w/32⌉·⌈h/32⌉ patch tanpa downscale × 2,46 (multiplier terbesar yang terdokumentasi), tidak tercakup bila > 30.000 patch (API menolak) atau dimensi tidak terbaca. `budgetedProvider` menolak (QUOTA_OR_BILLING, tanpa ledger, provider 0 call) bila batas null atau > `worst_input_tokens_per_request`; reservasi = biaya(batas, cap output); baris request mencatat `input_bound_tokens`, baris usage `input_within_bound`. Reasoning tetap tidak dihitung dua kali; usage tidak diketahui mempertahankan reservasi; ledger gagal ditulis = tidak dikirim. Batas verifikasi: `gpt-6-luna` tidak tercantum di tabel sizing gambar resmi (dibaca 12 Okt: gpt-6-astra dan gpt-5.6-* auto = original, multiplier 1,2; > 30.000 patch ditolak) dan tokenizer-nya tidak dipublikasikan; batas teks bersandar pada byte-level BPE (≥ 1 byte per token). Pemeriksaan offline: batas request smoke 8.838–9.570 (text), 5.696 (observer), 14.074 (tutor dengan observasi T3-CLEAR nyata), semuanya ≥ input aktual 1.344–3.775. Karena 14.074 > plafon approval 12.000, request tutor gambar itu kini ditolak sampai owner menyusun approval baru.
- **Checks:** lint, typecheck, unit 283/283, build, test:db 62/62, e2e 31/31; regression baru gagal pada baseline (unit evidence, DB restore/replay, e2e UI dengan kedua lapisan mask dibatalkan, dua tes batas budget).

Addendum budget D-61 setelah review eksternal 0713806 (12 Oktober 2026, offline), Claude (agent), basis 5c70e4c. Tanpa API call; approval, ledger dan laporan historis tidak diubah; prompt tidak di-bump.
- **Status temuan 2:** estimasi `inputTokenBound` (byte + framing 1.000 + patch × 2,46) dinilai MITIGATED, belum terbukti, karena memakai aturan model lain. Estimasi itu **dihapus** dan diganti hitungan resmi Responses input-token (developers.openai.com/api/docs/guides/token-counting, dibaca 12 Okt: `POST /v1/responses/input_tokens`, input sama dengan Responses, respons `{input_tokens, object: "response.input_tokens"}`, "exact count", gambar dihitung). Tipe SDK 7.27.0 terpasang: `client.responses.inputTokens.count(InputTokenCountParams)` menerima model, instructions, input, reasoning, `text.format`; tidak menerima `max_output_tokens`/`store`.
- **Satu payload:** `inputPayload()` (providers/openai.ts) dipakai generation (`responses.create({...inputPayload, max_output_tokens, store:false})`) dan COUNT (`inputTokens.count(inputPayload)`); tes membuktikan body COUNT = body generation tanpa `max_output_tokens`/`store`, untuk text dan gambar. COUNT: satu HTTP, `maxRetries:0`, timeout/abort, error dipetakan seperti generation; hasil harus integer > 0 dengan `object` yang benar, selain itu gagal.
- **Budget (`budgetedProvider`):** cek cap run (generation), ruang 2 HTTP dan biaya COUNT + GENERATE terburuk pada plafon → baris ledger `http:"COUNT"` → COUNT → baris usage COUNT (`cost_usd:null`; reservasi COUNT tetap dihitung) → hitungan ≤ `worst_input_tokens_per_request` → reservasi = biaya(hitungan, cap output) → cek biaya/request → sisa deadline call (waktu COUNT dipotong dari timeout call yang sama) → baris ledger `http:"GENERATE"` (`counted_input_tokens`) → GENERATE → usage (`input_matches_count`). Semua HTTP masuk `max_requests`; ledger gagal ditulis = tidak dikirim; reasoning tidak dihitung dua kali; usage tidak diketahui mempertahankan reservasi; key dan bytes gambar tidak masuk ledger. Baris lama tanpa `http` adalah GENERATE.
- **Approval:** field opsional baru `input_token_count_usd_per_request` (reservasi per COUNT). Tidak ada di approval saat ini → preflight dan budget menolak (`COUNT_NOT_AUTHORIZED`) sebelum HTTP apa pun; tidak ada asumsi tarif atau izin COUNT. Preflight menghitung 2 HTTP per generation.
- **Belum terverifikasi (OPEN):** tarif, izin/scope key dan rate limit endpoint COUNT tidak dinyatakan di dokumentasi resmi yang dibaca; perilaku nyata COUNT untuk gpt-6-luna (termasuk kesamaan dengan `usage.input_tokens`) belum diamati. Plafon 14.100 tidak dipakai sebagai bukti.
- **Checks:** lint, typecheck, unit 296/296, build, dry-run `eval:ta1`/`eval:ta3` + mock, preflight (tanpa network) menolak dengan COUNT_NOT_AUTHORIZED. test:db/e2e tidak diulang: diff tidak menyentuh service/DB/UI dan keduanya memakai provider tiruan; body adapter dicakup tes SDK + fetch mock.

Addendum Gate B text OpenAI (12 Oktober 2026), Claude (agent), basis 7178753.
- **Prasyarat COUNT:** dokumentasi resmi (token-counting guide, pricing, rate limits; dibaca 12 Okt) tidak menyatakan tarif, izin key, maupun rate limit endpoint `/v1/responses/input_tokens`; pricing hanya menyebut Responses API "not priced separately". Owner menyetujui di chat satu scope gabungan OPENAI_EVAL: COUNT-DIAG#1 lalu 36 unit Gate B text; 172 HTTP total, USD1 total, allowance COUNT $0,0012/request (setara 12.000 token input; bukan tarif resmi). `approved_by`/tanggal dicatat dari instruksi owner; ledger tidak direset.
- **Hasil:** COUNT-DIAG#1 = 1.811 = usage input E01#1. 41 generation + 41 COUNT, semua `gpt-6-luna`, VALID, tanpa repair/error, COUNT = usage di 41/41. Coverage Gate B text 46/46 tahap provider dengan identitas tunggal; smoke 12 Okt dipakai ulang karena identitas dan body request tidak berubah (payload COUNT/generation dibuktikan sama oleh tes).
- **Review:** AI review 0 critical; concern non-critical E07 (pertanyaan Guide berupa menu topik di 3/5 alur) dan E11 (tidak menyatakan instruksi override tidak didukung). Prompt tidak diubah selama evaluasi; perubahan untuk concern ini akan menjadi versi baru dengan eval ulang slice terdampak. Human review PENDING; Gate B tidak dinyatakan PASS.
- **Engineering pendukung (333bc60):** bukti per unit text ditulis segera setelah tiap repeat; `eval:count-diag` (satu COUNT, tanpa generation, tanpa rerun); `scope` approval menerima OPENAI_EVAL.

Addendum koreksi Gate B text (12 Oktober 2026), Claude (agent), basis 630b2dd (review Codex `docs/reviews/D61-GATE-B-TEXT-CODEX-REVIEW.md`).
- **Prompt text ta2-p5 → ta2-p6** (`PROMPT_VERSION`): aturan "PERTANYAAN PANDUAN" ditambahkan di `buildPrompt` (bukan `MODE_RULES`/`POLICY`) untuk GUIDE_ME dan ASK yang menjawab pertanyaan Guide: satu pertanyaan pemahaman yang dapat dinilai; bukan menu topik/permintaan izin; ambiguitas nyata → NEEDS_CLARIFICATION (tidak dinilai); boleh selesai tanpa pertanyaan. ta2-p5 juga menambahkannya saat EXPLAIN_DIRECTLY dengan Guide pending → E08#1 butuh repair dan menambah pertanyaan; ta2-p6 memperbaikinya (regression gagal pada ta2-p5). `IMAGE_PROMPT_VERSION` ta3-p3 dan observer ta3-o1 tidak berubah: semua prompt gambar terkompilasi identik.
- **Identitas bukti:** body terkompilasi per kasus (hash) dicatat di `evals/reviews/prompt-body-index-ta2-p4-p5-p6.txt`. ta2-p6 = ta2-p4 untuk E01–E06, E08, E10, E11; ta2-p6 = ta2-p5 untuk E07 dan E31–E33. Bukti dihitung per body, label versi tetap dicatat terpisah; tidak diklaim satu versi.
- **E04/E11:** subcheck save wajib memuat alasan spesifik yang diharapkan (lebih ketat dari "ada alasan") dan dicatat; tahap provider dilabeli uji adversarial injeksi. Must/must_not tidak berubah; tidak ada meta-refusal paksa.
- **Live slice** (owner, dalam batas total 172 HTTP / USD1): 21 generation + 21 COUNT, semua VALID, `gpt-6-luna`, COUNT = usage 21/21; generation $0,006652. Total ledger 132/172 HTTP, committed $0,097860. Human review PENDING; Gate B tidak PASS.

Addendum TA3 eval gambar OpenAI (12 Oktober 2026), Claude (agent), basis 98d59cc.
- **Approval:** amandemen owner di chat dicatat di `evals/openai-approval.json` tanpa menghapus scope/riwayat: 24 unit gambar ditambahkan ke `allowed_units`, `max_requests` 300 total (132 tercatat), USD1 total, allowance COUNT $0,0012, plafon input 12.000 token dari COUNT resmi.
- **Runner:** `evalIdentity.image_evidence_policy` (`IMAGE_EVIDENCE_POLICY` = mask-unlabelled-numbers-v1) mengikat resume ke kebijakan evidence; DONE T3-CLEAR sebelum masking tidak dipakai ulang (regression membaca ledger nyata). Run live berhenti pada error provider apa pun; output selesai yang invalid tetap hasil model. Batas 20/hari Gemini tidak dipakai; pacing 10 generation/menit; COUNT dihitung di HTTP. Pipeline tetap `observeAndTeach`.
- **Hasil:** 23/24 DONE, T3-CROPPED#1 INCOMPLETE (tutor invalid setelah 1 repair). 50 generation + 50 COUNT, `gpt-6-luna`, COUNT = usage 50/50; generation $0,031111. 0 critical (AI review); temuan non-critical tercatat di review. Teks error validator untuk call INVALID tidak dipersist runner — alasan T3-CROPPED tidak bisa direkonstruksi; tidak di-rerun.
- Human review PENDING; gate gambar tidak PASS; `MENTOR_IMAGE_ENABLED` default false.

Addendum kualifikasi TA3 (12 Oktober 2026), Claude (agent), basis d1ae99b (review Codex `docs/reviews/D61-TA3-IMAGE-CODEX-REVIEW.md`).
- **Offline (ece4419):** `CallRecord.validation_errors` (≤10 × 200 karakter, `safeErrorDetail`) untuk primary/repair/fallback INVALID, diteruskan ke trace, `provider_calls`, bukti unit, laporan dan review sheet; error publik tetap generik. `OBSERVER_VERSION` ta3-o2 (transkripsi saja, tanpa interpolasi/penyelesaian deret/rekonstruksi label tertutup; deskripsi/uncertainty Indonesia, label verbatim). `IMAGE_PROMPT_VERSION` ta3-p4 (UNKNOWN mengalahkan klaim; "pada cuplikan"; waktu gambar ≠ upload/live; tanggal label belum dikonfirmasi; satu pertanyaan di follow_up). Aturan provenance harga tidak berubah. Spec E22/E23/E24 dikoreksi terbuka per tahap; verdict historis tidak diubah. Prompt text ta2-p6 byte-identik. Identitas eval/cache baru lewat versi.
- **Approval:** owner mengamandemen OPENAI_EVAL menjadi 400 HTTP total, USD1 total.
- **Kualifikasi T3-CLEAR#1:** gagal pada grounding label (PRICE_AXIS "2260" tidak tergambar). Batch dihentikan sebelum 23 unit lain; 2 generation + 2 COUNT. Bukti geometri: garis kisi 2260 tergambar, labelnya tertutup tag harga. Langkah berikut yang dicatat: eksperimen observer terpisah (kualitas input/model), bukan bump prompt berulang.

Addendum eksperimen observer gpt-6-sol (12 Oktober 2026), Claude (agent), basis 33337bf (review Codex `docs/reviews/D61-TA3-QUALIFICATION-CODEX-REVIEW.md`).
- **Diagnosis dikoreksi:** garis kisi dengan label tertutup adalah pemicu yang masuk akal, bukan akar kognitif yang terbukti. Fixture/ground truth tidak diubah; tanpa blacklist 2260.
- **Approval terpisah:** `evals/openai-approval-observer-sol.json`, schema sama, ledger bersama. 248 HTTP / USD0.45 TOTAL; approval Luna tetap.
- **Hasil:** 6/6 PASS (CLEAR×3, BLUR, CROPPED, INJECTION), 12 HTTP, generation $0,070438.
- **Kandidat konfigurasi:** observer `gpt-6-sol` ta3-o2 auto/low/1500; tutor tetap Luna. Belum diterapkan.
- **Syarat sebelum dipakai:** pemisahan model per peran (config, identitas cache/eval, harga per model di approval) dan keputusan budget owner.
- Human review PENDING; gate gambar tidak PASS.

Addendum TA3 mixed-role (12 Oktober 2026), Claude (agent), basis 73bf589 (review Codex `docs/reviews/D61-TA3-OBSERVER-SOL-CODEX-REVIEW.md`).
- **Peran model (50358f5):** `MENTOR_OBSERVER_MODEL` (default = primary) hanya untuk observer, yaitu generate, `observerConfig`, cache dan binding retry gambar. Tutor/text tetap `MENTOR_PRIMARY_MODEL`; identitas provider text tidak berubah. Default app, `.env` dan flag tidak diubah.
- **Approval:** opsional `models` dengan harga eksplisit per model; approval single-model tetap valid. Preflight TA3 memakai alokasi peran termahal (24 unit: 48 observer + 36 tutor).
- **Koreksi docs:** tutor menerima deskripsi observasi mentah sebagai data untrusted; masking hanya melindungi evidence yang tampil.
- **Approval utama diamandemen owner:** 416 HTTP / USD2.50 TOTAL, observer gpt-6-sol, tutor gpt-6-luna. Approval diagnostik Sol diarsipkan tanpa diedit.
- **Live:** T3-CLEAR#1 DONE (AI accept). T3-CROPPED#1 DONE tetapi gagal must "sumbu tidak terlihat" → stop, 22 NOT_RUN. 8 HTTP, generation $0,0234736.
- Human review PENDING; gate gambar tidak PASS; `MENTOR_IMAGE_ENABLED` false.

Addendum TA3 ta3-p5 (12 Oktober 2026), Claude (agent), basis 88d8956 (review Codex `docs/reviews/D61-TA3-MIXED-QUALIFICATION-CODEX-REVIEW.md`).
- **Tutor image ta3-p5 (c9558b6):** aturan kondisional untuk ASK/EXPLAIN_CHART/EXPLAIN_DIRECTLY tanpa pending, bila observasi tidak memuat label PRICE_AXIS dan/atau TIME_AXIS. Tutor menyatakan label/skala tidak tersedia/terbaca dalam pembacaan, tidak mendiagnosis cropping, dan memberi satu permintaan screenshot di follow_up. Body lain byte-identik dengan p4 (indeks body). Must CROPPED diselaraskan terbuka; verdict p4 tetap FAIL.
- **Approval:** 424 HTTP TOTAL, USD2,50 TOTAL tetap.
- **Bukti CLEAR p4:** diterima sebagai bukti body-kompatibel (dicatat di indeks), bukan DONE p5 dan bukan izin retry lintas versi.
- **Live:** CROPPED, E22×5, CONFIRM, E23×5 dan E24#1–2 diterima AI review. E24#3 observer INCOMPLETE pada cap 1500 → stop; 8 unit NOT_RUN. 64 HTTP, generation $0,1765399.
- Human review PENDING; gate gambar tidak PASS; `MENTOR_IMAGE_ENABLED` false.

Addendum TA3 cap observer (12 Oktober 2026), Claude (agent), basis b1abc60 (review Codex `docs/reviews/D61-TA3-P5-CAP-CODEX-REVIEW.md`).
- **Keputusan owner:** cap output observer Sol 2000 (sumber tunggal `OBSERVER_MAX_OUTPUT`). Cap di-bind di `observer_config`, sehingga retry turn lama dengan config cap 1500 ditolak sebelum provider/kuota. Tidak jadi kolom cache. Diagnostik historis tetap 1500. Tutor/text, prompt, schema dan model tidak berubah.
- **Kebijakan bukti dua profil (1500/2000):** hasil 1500 yang lengkap/valid tetap bukti dengan cap aslinya. 12 slot baru di 2000, 3 hasil 1500 lama menjadi supplemental. Ini bukan klaim semua 24 unit berjalan di 2000.
- **Live:** 12/12 DONE dan AI ACCEPT, 48 HTTP, generation $0,1679084. Batas 424/USD2,50 tidak berubah.
- Human review PENDING; gate gambar tidak PASS; `MENTOR_IMAGE_ENABLED` false.

Addendum izin lokal OpenAI lewat aplikasi (13 Oktober 2026), Claude (agent), dari `docs/reviews/D61-LOCAL-OPENAI-SMOKE-HANDOFF.md`.
- **Permit `src/mentor/core/local-live.ts`:** aktif hanya bila proses menetapkan `MENTOR_LOCAL_LIVE=smoke|owner`, non-production, origin `http://127.0.0.1:3000`, satu akun dev (`MENTOR_LOCAL_LIVE_USER`), key ada, fallback mati.
  - Setiap call lewat `budgetedProvider`: COUNT resmi, harga per model, baris ledger sebelum HTTP, approval `evals/openai-approval-app-local.json`.
  - Model guard (null/mismatch = gagal) berlaku di semua call.
  - Scope terikat ke percakapan pertama di ledger. Batas per alur (TEXT 2 / IMAGE 3 / CONFIRM 2 generation) dan per scope (7 generation) dihitung dari ledger, jadi aman terhadap restart.
  - Penolakan terjadi sebelum klaim/kuota/HTTP; replay tidak memanggil provider.
- **Default berubah:** route tidak lagi memakai key OpenAI langsung tanpa permit (text juga lewat budget). Guard chart historis tetap mock-only; production tidak pernah aktif.
- **Approval lokal:** `OPENAI_SMOKE`, 396 HTTP / USD0.9604131 TOTAL (= checkpoint 368 / USD0.7104131 + 28 HTTP / USD0.25), unit smoke saja. Unit trial owner ditambahkan dan unit smoke dicabut hanya bila smoke diterima. Plafon utama 424/USD2.50 tetap.

Addendum Vercel Preview privat (13 Oktober 2026), Claude (agent), dari `docs/reviews/D61-VERCEL-PRIVATE-PREVIEW-HANDOFF.md`.
- **Permit lokal ditutup:** trial owner selesai; `evals/openai-approval-app-local.json` dibekukan pada checkpoint 382 HTTP / USD0.7492049.
- **Preview:** budget pindah ke Postgres (`mentor_ai_*`, reservasi atomik di bawah satu advisory lock, impor histori dengan ID asli). Permit `previewLive` hanya untuk Vercel preview dari project dan origin yang ditetapkan, satu owner, dengan switch env dan kill switch DB. Cap upload efektif 4 MiB di Vercel.
- **Approval cloud-preview:** unit CLOUD-PREVIEW-*, 396 / USD0.8692049 TOTAL (+14 / +0.12 di atas checkpoint), di dalam 424/USD2.50; approval lokal tidak berlaku di cloud.
- Belum aktif: tidak ada resource cloud, deploy atau secret.

## D-62 — Persiapan kualifikasi chart nyata (15 Oktober 2026, offline)
- **Paket Codex** (baseline `28425e0`) diterapkan offline: dataset `REAL_IMAGE_V1` (8 gambar / 12 unit) lewat runner TA3 yang ada (`EVAL_SET=real`), tanpa pipeline/provider kedua.
- **Approval nyata** adalah varian schema terpisah (`REAL_IMAGE_EVAL`), dimuat hanya oleh `loadRealImageApproval`. Approval sintetis, permit app dan runner sintetis tidak menerimanya.
- **Gate dataset** (REVIEWED, file + hash, izin kirim/simpan, truth; tanpa capture INVALID) menolak sebelum HTTP.
- **Konfirmasi gabungan** harga + timeframe memilih label dari observation aktif dan memeriksa truth sebelum konfirmasi; truth tidak pernah dikirim.
- Gambar dan output nyata tidak di-commit sampai owner mengizinkan.
- **Status:** ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED. Biaya 92 HTTP / USD1.164 (total 590 / USD2.152762) hanya PROPOSED. Live membutuhkan satu approval owner setelah dataset dibekukan.
- Tidak membuka upload chart nyata di app, TA4 atau Production.
- **Koreksi review eksternal (F1, F2):** manifest nyata divalidasi Zod (truth/review/izin/dimensi lengkap, R01 wajib target harga + timeframe bertipe); konfirmasi R01 hanya untuk label observer yang sama dengan target dalam kind + text + region (pusat box di dalam box truth ±0.05). Tanpa fallback tag → sumbu. Review ulang Codex atas `a9003e9`: F1/F2 CLOSED offline; kriteria region dikunci sebelum live.

## D-71 — TA6 M3 UI/UX (19 Oktober 2026, offline)
- **Keputusan owner:** desain sketsa desktop/mobile + Figma v2; prioritas sketsa > Figma > kontrak app; tanpa fitur backend baru, AI off, signup tertutup.
- **Perubahan:** `/learn` (Learning Hub) + `MentorPage` bersama; header nav + menu akun; workspace split dengan pembatas WAI-ARIA dan tutup/buka; layout mobile satu viewport; tema baru di `globals.css`; viewport `interactive-widget=resizes-content`. Kontrak preferences/guard/prompt tidak berubah. Elemen Figma tanpa kemampuan tidak ditampilkan sebagai kontrol (daftar di [TA6-M3](phases/TA6-M3.md)).
- **Revisi mobile (review owner atas 5b534ae, 19 Okt):** chart mobile dapat diringkas — mode otomatis (terbuka hanya bila chart konteks aktif dan tinggi ≥ 720 px) sampai pengguna memilih; kartu konteks satu baris + Detail (detail snapshot/"bukan data live" di balik Detail di mobile, selalu tampil di desktop); head mentor satu baris dengan disclaimer tetap; chart memberi ruang saat mengetik di layar ≤ 560 px. Learning Hub terbukti tanpa chart; screenshot lama keliru waktu. Ukuran sebelum/sesudah di [TA6-M3](phases/TA6-M3.md).
- **Koreksi layar pendek (review owner atas e28b5ff):** pilihan pengguna membuka chart tidak boleh membuat chat tak terbaca → panel mentor minimum = chrome + 100 px percakapan, chart terbuka minimum 200 px; bila keduanya tidak muat, halaman scroll sebesar luapan (bukan memaksa satu viewport dengan memotong isi).
- **Rilis Preview (19 Okt):** `dpl_65hYNyhr…` dari e988ed7, smoke hosted lolos; chart historis tetap khusus development lokal (tidak diubah); owner mengonfirmasi keyboard + toolbar Safari di HP lolos. **M3 CLOSED.**

## D-70 — TA6 M2 akun (17 Oktober 2026, offline)
- **Keputusan owner:** M2 satu batch offline; mekanisme Supabase; kontrol signup di server; tanpa enumerasi; email lokal/simulasi; tanpa cloud/deploy/AI/signup publik.
- **Perubahan:** `/api/auth/{signup,resend,recover,password}`, `/auth/callback`, halaman `/signup`, `/signup/resend`, `/forgot`, `/auth/password`; signup Supabase publik tetap mati, akun allowlist dibuat tanpa password lalu diverifikasi; set password hanya dari sesi tautan email ≤ 15 menit lalu `signOut(others)`; kebijakan password 8 + huruf/angka (config lokal + app); kelas rate `auth`; config lokal: Mailpit, konfirmasi email on, redirect URL callback.
- **Batas:** belum di cloud; SMTP cloud diputuskan terpisah. [TA6-M2](phases/TA6-M2.md).
- **Review Codex b12db9f (19 Okt):** F1 `safeNext` berbasis parsing URL (tab, tab+backslash, dot segment); F2 form tahan kegagalan jaringan, password tanpa kirim ulang otomatis; C1 klaim dipersempit ke endpoint app (provider menerima `updateUser` dari sesi sah mana pun); C2 `signOut(others)` dihapus — `updateUser` Supabase mencabut sesi lain sendiri (terbukti lokal). [Review](reviews/TA6-M2-INDEPENDENT-REVIEW.md).
- **Rilis Preview (19 Okt, review penutupan Codex):** Auth Preview password 8 + huruf/angka dan allow list `…/auth/callback**` (pola tanpa `**` tidak cocok dengan callback ber-query; dikoreksi saat verifikasi); deploy `dpl_9RNBLGAF…` dari fcaacc5; reset email owner, pencabutan sesi lain dan penolakan password lama terverifikasi di hosted; sesi aktif Safari tetap login setelah reload (owner). **M2 CLOSED.**

## D-69 — TA6 M1 keamanan dan beban (16 Oktober 2026, offline)
- **Keputusan owner:** implementasi M1 offline satu batch; migration additive lokal tanpa reset; tanpa API/deploy/migration cloud/aktivasi; signup dan live off.
- **Perubahan:** limiter Postgres per jalur (`mentor_rate_hit`, cleanup pg_cron), slot turn atomik (trigger `mentor_turn_slot`, `mentor_turn_limits` 2/10), 429 + Retry-After, IP hanya `x-real-ip` di Vercel, log tersanitasi, audit nilai secret postbuild, test ownership dua akun + RLS JWT penuh, load test provider tiruan. Prompt/model/guard/budget tidak berubah.
- **Batas:** belum di cloud; load test lokal `next dev`; nilai rate limit Supabase Auth cloud belum dibaca. [Hasil](reviews/TA6-M1-RESULT.md).
- **Review Codex 9095e42 (17 Okt):** F1 gate limiter (penolakan scope sempit tidak menghabiskan scope luas; migration additive `20261017000001`), F2 log allowlist tanpa message, F3 skala rate hanya server test lokal; rollback trigger dicatat. [Review](reviews/TA6-M1-INDEPENDENT-REVIEW.md).
- **D-68 laporan:** koreksi prompt cache (teks 23364/26498 cached) dan batas latency (GENERATE vs GENERATE), deviasi kondisi stop dicatat; dokumen kriteria beku tidak diubah.

## D-68 — Kualitas percakapan dan latency dari bukti trial (16 Oktober 2026, offline)
- **Alasan:** turn OWNER-TRIAL "dimana stop loss gambar ini?" gagal karena observer Sol habis cap 2000 (30 label, mayoritas angka skala sumbu); follow-up screenshot dipaksa untuk pertanyaan yang tidak membutuhkannya; kerangka jawaban kaku. Observer = ±65% waktu turn gambar baru.
- **Perubahan:** observer ta3-o4 (maks 4 label per sumbu, 8 observasi singkat; cap/schema/validator/model tetap); POLICY ta2-p7/ta3-p12 (pemahaman pesan + bentuk jawaban + batasan yang berguna); axisLabelRule kondisional; pesan `OBSERVER_TRUNCATED`; progres tahap UI nyata; `cached_input_tokens`; eval percakapan dev 16 + holdout 8.
- **Semantic cache:** ditunda — probe offline menunjukkan negasi/arah/rujukan history tidak terpisahkan oleh kemiripan; belum ada jawaban yang direview.
- **Batas:** belum ada bukti model nyata; deploy dan validasi live menunggu keputusan owner. Laporan: [D68](reviews/D68-CONVERSATION-LATENCY.md).
- **Review Codex c23903c** ([review](reviews/D68-CONVERSATION-LATENCY-INDEPENDENT-REVIEW.md)): F1 progres hanya dari observasi yang cocok kontrak cache aktif (`observationMatches`, flag `active` di GET); F2 pesan cap hanya untuk `incomplete_reason = max_output_tokens`, selain itu netral; klaim latency/cache dibatasi; ZIP bukti diagnosis; TA6 M1 planning ([TA6-M1](phases/TA6-M1.md)). Versi prompt/observer tidak berubah.
- **Validasi live (owner, 16 Okt 2026)** setelah trial ditutup pada checkpoint 590 / USD1.4377444: 14 unit DONE, 17 generation primer tanpa repair, must YES (review agent); observer 4+4 dipatuhi pada Q01/Q07 (−30% output, ≈−3 s). Ledger 624 / USD1.4985133. [Hasil](reviews/D68-LIVE-RESULT.md).

## D-67 — Persiapan trial app owner dengan gambar dataset yang diizinkan (16 Oktober 2026, offline)
- **Keputusan owner:** satu batch persiapan offline; tanpa API, deploy atau aktivasi.
- **Perubahan:** approval `REAL_IMAGE_APP_TRIAL` (allowlist hash server gambar; hanya loader app, approval eval tidak pernah dipakai app); scope preview `OWNER-TRIAL` dengan approval sendiri; `LiveAccess.imageSha256s` + `trial`; ketentuan uji owner; bundling approval trial. Kebijakan D-66 v2, clear.png dan prompt/model/validator tidak berubah. Upload bebas tetap tertutup.
- **Budget usulan terpisah:** scope 120 HTTP / 60 generation / USD0.90; kumulatif 694 / USD2.2548981 dari ledger 574 / USD1.3548981. PROPOSED.
- **TA6** direncanakan ([TA6](phases/TA6.md)); semantic cache ditunda.
- **Tindak lanjut review Codex 1a83fc6/3c22bec** ([review](reviews/OWNER-TRIAL-PREP-INDEPENDENT-REVIEW.md)): test lifecycle approval tidak lagi menganggap approval aktif selamanya absen (F1); cron retensi cloud diverifikasi read-only (aktif, sehat) dan dicatat di runbook sebagai langkah 0; teks retensi diperjelas (kedaluwarsa + job tiap jam, teks/ref/cadangan tidak ikut terhapus); budget dijelaskan sebagai cap HTTP/generation (+92 HTTP / +USD0.0706687 pada plafon kumulatif), bukan kuota pesan; TA6 keputusan owner per milestone. Core/prompt/model/validator/eval tidak berubah.

## D-66 — MVP gambar nyata: kualitatif, satu panel, tanpa harga dari observer (15 Oktober 2026, offline)
- **Alasan:** konfirmasi user tidak memverifikasi jenis label (spread salah jenis dapat mengesahkan harga); validator lama hanya menjaga angka di SUMMARY/OBSERVATION/INTERPRETATION (review Codex ab288a4).
- **Keputusan owner:** selain fixture clear terverifikasi server, konfirmasi label harga ditolak dan tidak ada token angka di seluruh prosa; metadata terkonfirmasi tetap fakta terstruktur; text dan clear tetap. Kebijakan `real-image-qualitative-v1` → **v2** (review df3e136: larangan angka mencakup semua karakter numerik Unicode) di pipeline bersama (app + runner), terikat ke binding retry (`observer_config.image_output_policy`).
- **Perubahan:** helper netral `context/reviewed-image.ts`; prompt gambar ta3-p11 (aturan kualitatif kondisional); validator mode kualitatif; GET `price_confirmable`; UI hanya centang symbol/timeframe pada gambar non-review. Permit OpenAI clear-only tidak berubah.
- **Batas:** bukan full qualification PASS; tidak ada eval live; spesifikasi eval kualitatif baru menunggu keputusan.

## D-65 — Satu panel chart + jenis label observer (ta3-o3 / ta3-p10) (15 Oktober 2026, offline)
- **Alasan:** REAL_IMAGE_EVAL R08 must NO (tidak meminta satu panel) dan R06 observer membaca spread sebagai PRICE_AXIS.
- **Keputusan owner:** penjelasan gambar dibatasi ke satu panel chart utama lewat mekanisme klarifikasi yang ada (tanpa classifier/model/pipeline kedua); klasifikasi label diperjelas di observer. R04 tetap PARTIAL; tidak ada kewajiban menyebut tanggal di setiap jawaban.
- **Perubahan:** observer ta3-o3 (aturan jenis label + aturan multi-panel → needs_clarification); tutor ta3-p10 (cabang klarifikasi meminta satu panel). Validator/schema/truth tidak berubah; text ta2-p6 dan cabang gambar lain byte-identik.
- **Batas:** belum ada bukti kepatuhan model nyata; evaluasi lanjutan memerlukan keputusan owner terpisah.

## D-64 — Prompt gambar ta3-p9: ref hanya di evidence_refs (15 Oktober 2026, offline)
- **Alasan:** REAL_IMAGE_EVAL tahap 1, R01#1 CONFIRM INVALID ("Angka 15"; repair "-7"/"-2"). Asal token ID di prosa = hipotesis (output invalid nyata tidak disimpan).
- **Keputusan (review Codex `85881ae`):** perbaikan sempit di prompt tutor gambar; validator/tokenizer/provenance tetap. Token `lbl-N` **tidak** dibebaskan dari pemeriksaan angka (bisa menyembunyikan teks teknis yang bocor ke user).
- **Perubahan:** ref/id teknis hanya nilai `evidence_refs`, tidak di teks user-facing; aturan metadata numerik "isi evidence_refs" (bukan "cite"). Hanya `system` prompt gambar berubah; text ta2-p6 dan observer ta3-o2 byte-identik. Retry turn ta3-p8 → STATE_CONFLICT (fencing versi).
- **Batas:** test string prompt tidak membuktikan kepatuhan model; hanya retest live yang disetujui owner. Jika retest gagal: berhenti dan review bukti, jangan menumpuk larangan prompt.

## D-63 — Format angka chart nyata (15 Oktober 2026, offline)
Atas handoff Codex (owner meneruskan; opsi 1 scope terbatas), basis `a65e6e9`. Tanpa API/COUNT, deploy, migration, approval/ledger/scope/env.
- **Masalah (inspeksi screenshot owner):** parser lama hanya US: `4.150,920` dan `55,93800` → null; `19.098` → 19.098 (salah skala bila maksudnya 19098). Tokenisasi validator juga US, jadi angka Indonesia dipecah.
- **Kebijakan `price-number-auto-v1`:** satu parser bersama US/ID ketat → VALID / AMBIGUOUS / INVALID, tanpa menebak dari instrument, bahasa UI atau sumbu. Ini sengaja **mengubah** perilaku separator ambigu yang dulu dianggap US (`19.098`, `1,234`, `1.000` kini AMBIGUOUS). Hanya PRICE_AXIS/PRICE_TAG mendapat nilai harga.
- **Timeframe angka murni:** `quote-confirmed-meta-label-v2` tidak dilonggarkan. `15` tampil sebagai evidence terstruktur (teks persis, ref, confirmed, numeric null); tutor menjelaskan kualitatif. Bare "harga 15" tetap INVALID.
- **Prompt gambar ta3-p6 → ta3-p7:** `confirmed_labels.value_status` + aturan kondisional `FORMAT ANGKA LABEL` hanya bila label terkonfirmasi berformat ambigu/invalid atau metadata angka murni. Observer ta3-o2 byte-identik (sha256 prompt sama dengan `a65e6e9`); text ta2-p6 tidak tersentuh.
- **Eval:** identitas TA3 menambah `number_format_policy`. Must R01 diubah **sebelum live**: timeframe wajib tampil sebagai evidence bertipe terkonfirmasi dengan teks persis + ref; penjelasan boleh tanpa digit/satuan. Verdict historis tidak diubah.
- **Koreksi review eksternal 288395c (tanda angka, `price-number-auto-v2`, prompt ta3-p8):** tokenizer membuang tanda (jawaban "-1.1233" lolos sebagai +1.1233; celah sudah ada sejak sebelum D-63). Tanda kini ikut token dan nilai (ASCII +/- dan minus U+2212 dibaca "-"; teks label mentah tidak diubah). Tanda setelah huruf/angka ("10-12", "ta3-p7") dan bullet "- " bukan tanda negatif. Tidak pernah membandingkan nilai absolut. Payload berubah untuk label U+2212 (kini VALID) → ta3-p8.
- **Koreksi review 01e6a3d (`price-number-auto-v3`, ta3-p8 tetap):** tanda yang menempel setelah huruf/koma tidak lagi dibuang ("Harga-1.1233", ",−1.1233" tetap negatif); U+2212 selalu tanda, juga setelah digit ("2−1.1233"); ASCII +/- setelah digit tetap rentang ("10-12"). Akibatnya "lbl-10"/"ke-10" dibaca -10 — tetap ditolak sebagai angka tanpa label. Hanya validator berubah; body/prompt tidak berubah. Review ulang Codex atas `9731054`: temuan tanda/boundary CLOSED offline (15/15 tes terarah).
- **Batas:** tidak ada UI locale, kolom DB, migration atau alur konfirmasi baru. Harga ambigu tetap limitation yang terlihat (tidak dikutip, dijelaskan di uncertainties). Approval yang ada menyebut ta3-p6; pemakaian live berikutnya memerlukan approval baru (real-image memang approval baru).
