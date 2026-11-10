# Audit kesiapan peluncuran publik (8 November 2026)

Baca-saja: kode di `1a80a4f`, data Production lewat SELECT, turn tersimpan. Tanpa panggilan model/Brave, tanpa perubahan Production, tanpa implementasi. Angka kuota di bawah adalah contoh untuk keputusan owner, bukan keputusan.

## 1. Alur akun hari ini

| Tahap | Perilaku | Lokasi |
|---|---|---|
| Signup | Hanya email atau `@domain` di `MENTOR_SIGNUP_ALLOWLIST`; kosong = tutup. Signup publik Supabase mati; server membuat akun lewat admin API. Jawaban sama untuk email terdaftar atau tidak. Rate limit `auth`: 3/jam per email, 10/10 menit per IP, 60/menit global. | `src/mentor/auth/policy.ts`, `src/mentor/auth/service.ts`, `src/mentor/core/rate-limit.ts` |
| Verifikasi email | Akun dibuat dengan `email_confirm: false`, lalu tautan verifikasi dikirim. Perilaku login akun yang belum terverifikasi tidak diuji dalam audit ini. | `src/mentor/auth/service.ts` |
| Membership AI | Dua lapis yang harus cocok: env `MENTOR_PRODUCTION_OWNER_ID` + `MENTOR_PRODUCTION_MEMBER_IDS` (maksimal satu UUID tambahan) dan kolom `production_member_ids` di scope `OWNER-PRODUCTION`. | `src/mentor/core/production-target.ts`, `supabase/migrations/20261024000001_production_two_accounts.sql` |
| Consent | Per akun (`mentor_production_consents`); hanya anggota scope aktif yang bisa menyetujui. | migration yang sama |
| Izin AI | Satu scope dan satu ledger bersama: USD5 / 250 HTTP / 125 generasi total untuk semua anggota, aktivasi 21 Okt + expiry (batas 21 hari, D-95), kill switch `enabled`. Approval `evals/openai-approval-production.json` mengunci `production_members: 2`, `duration_days: 14`, dan batas maksimum itu. | `production-live.ts`, `mentor_production_state`/`_reserve` |
| Pembatas lain | Per akun: 30 turn, 20 upload, 10 analisis gambar per hari; turn 6/menit dan 60/jam per akun, 20/menit per IP, 60/menit global. | `src/mentor/core/config.ts`, `rate-limit.ts` |

Data: 2 akun Auth, keduanya terverifikasi; Production 178/250 HTTP, 89/125 generasi, committed USD2,2591261 (termasuk reservasi COUNT lama USD2,112), expiry 11 Nov 11:22 UTC.

### Akun ketiga sekarang

1. Bisa mendaftar hanya bila emailnya ada di `MENTOR_SIGNUP_ALLOWLIST` (nilai env tidak dibaca dalam audit ini).
2. Setelah verifikasi dan login, aplikasi terbuka: chart TradingView, riwayat, halaman belajar. Panel AI menyatakan AI tidak tersedia ("AI Production hanya tersedia untuk akun yang diizinkan."); pesan tidak dikirim ke AI dan tidak diganti jawaban tiruan. Consent tidak bisa diberikan: pemeriksaan membership menolak lebih dulu.
3. Menambahkannya sebagai anggota **tidak bisa** hanya lewat env: `MENTOR_PRODUCTION_MEMBER_IDS` menerima maksimal satu UUID. Dua UUID membuat target Production tidak valid, sehingga AI berhenti untuk **semua** akun (fail closed). Approval juga mengunci `production_members: 2`.
4. Kalaupun ditambahkan lewat perubahan kode, ia memakai sisa jatah bersama yang sama.

## 2. Perubahan minimal agar akun baru punya kuota sendiri

Inti: ledger sudah mencatat `run_id` = id percakapan, dan percakapan punya `owner_id`. Pemakaian per akun bisa dihitung tanpa tabel ledger baru.

1. **Membership:** ganti daftar UUID dengan "akun terverifikasi" di balik flag terpisah (mis. `MENTOR_PRODUCTION_ACCESS=verified`), tetap bersama kill switch global. Mode daftar UUID lama tetap ada untuk rollback.
2. **Kuota per akun:** di `mentor_production_reserve`, tambahkan cek pemakaian akun itu (join `mentor_conversations.owner_id`) per hari dan per bulan, di samping total global. Tetap di bawah advisory lock yang sama.
3. **Plafon global:** batas biaya per bulan kalender (UTC) menggantikan total seumur scope, dihitung dari `coalesce(cost_usd, reserved_usd)` seperti sekarang. Biaya kosong tetap dihitung sebagai reservasi.
4. **Pengganti expiry beta:** periode bergulir per bulan untuk plafon dan kuota; aktivasi + 21 hari dihapus dari syarat `enabled`. Kill switch dan plafon tetap fail closed.
5. **Approval:** skema baru (mis. `PUBLIC_BETA`) tanpa `production_members` dan `duration_days`, berisi kuota per akun, plafon bulanan, dan profil model. Approval lama tetap valid untuk rollback.
6. **Consent:** tetap per akun; teks ketentuan diperbarui (sekarang menyebut beta dan batas bersama).

Regression yang dibutuhkan: akun ketiga mendapat kuotanya sendiri; habisnya kuota satu akun tidak menahan akun lain; plafon global menahan semua; biaya kosong tetap dihitung; kill switch dan pergantian bulan; mode UUID lama tetap bekerja.

## 3. Usulan batas (angka untuk diputuskan owner)

Biaya terukur di ledger (token × harga approval, belum dicocokkan dengan tagihan): turn teks ±USD0,0005; analisis gambar ±USD0,008–0,026 (observer Sol) + teks; pencarian Brave USD0,005 (di luar ledger OpenAI; kredit gratis Brave sekitar 1.000 pencarian/bulan). Reservasi terburuk sesudah D-96: teks USD0,0048, gambar USD0,0904.

| Batas | Sekarang | Contoh untuk dipilih |
|---|---|---|
| Turn teks per akun | 30/hari (umum) | 20/hari, 200/bulan |
| Analisis gambar per akun | 10/hari | 3/hari, 30/bulan |
| Pencarian berita per akun | tidak ada batas sendiri | 5/hari |
| Biaya per akun | tidak ada | USD0,50/bulan (reservasi dihitung) |
| Plafon global | USD5 total seumur scope | USD20/bulan, ditambah alert pada 50% dan 80% |
| Rate limit turn | 6/menit, 60/jam per akun; 20/menit per IP; 60/menit global | Tetap, dan 60/menit global ditinjau ulang setelah beta terbuka |
| Signup | Allowlist | Allowlist undangan dulu, lalu terbuka |

Contoh hitung: 100 akun aktif × 20 turn teks × 30 hari × USD0,0005 ≈ USD30/bulan teks saja, sehingga plafon global yang menentukan, bukan kuota per akun. Gambar 3/hari jauh lebih mahal per panggilan; observer Sol adalah biaya terbesar.

## 4. Versi prompt sebagai kebutuhan audit

Kolom `prompt_version` di `mentor_turns` hanya berisi prompt tutor (`ta2-p14`/`ta3-p19`). Versi sintesis berita (`news-s6`) dan observer gambar tidak tercatat per turn; hanya bisa disimpulkan dari deployment. Kebutuhan: setiap turn menyimpan versi semua prompt yang benar-benar dipakai (tutor, observer, sintesis berita), dan setiap baris `provider_calls` menyebut prompt mana yang dipakai. Tanpa itu, kualitas jawaban publik tidak bisa diaudit setelah rilis berikutnya.

## 5. Inventaris teks berulang atau terlalu teknis

Target: inti dulu, satu kesimpulan, judul tidak berulang, ketidakpastian sekali, biaya dan timestamp teknis di panel detail. Sumber, tanggal laporan, dan peringatan relevan tetap.

| # | Tempat | Sekarang | Masalah | Usulan |
|---|---|---|---|---|
| 1 | Judul section berita | "Kesimpulan dan fakta dari sumber" muncul tiap SUMMARY (5× di `0c98b158`) | Judul berulang | Satu judul "Kesimpulan" untuk SUMMARY pertama; laporan berikutnya sebagai daftar tanpa judul |
| 2 | Ketidakpastian | Satu paragraf "Ketidakpastian: …" berisi 5 kalimat; 3 di antaranya tentang waktu belum terverifikasi | Berulang | Satu kalimat terpenting; sisanya di panel detail; hapus duplikat antara kalimat model dan kalimat tetap |
| 3 | Ringkasan panel berita | `Berita terbaru · dicari 2026-11-05T07:59:44.876Z UTC · jendela 72 jam terakhir · estimasi biaya pencarian $0.005` | ISO timestamp, biaya di judul | `Berita terbaru · dicari 5 Nov 14.59 WIB`; jendela dan biaya di detail |
| 4 | Daftar sumber | `tanggal halaman: 2026-11-04T06:33:03 (zona waktu tidak disebut) · waktu publikasi belum terverifikasi` | Teknis dan dua keterangan untuk satu hal | `4 Nov · waktu terbit belum pasti` |
| 5 | Panel AI | `AI tersedia · 72 request API tersisa`, lalu request API, panggilan model, dan USD 2,7409 | Istilah teknis; USD masih memuat reservasi COUNT lama | `AI tersedia · sekitar N pertanyaan lagi hari ini`; angka teknis di detail |
| 6 | Chip jawaban konsep | "Penjelasan umum · bukan materi terkurasi" di setiap jawaban konsep | Berulang | Sekali per percakapan, atau di detail |
| 7 | Campuran bahasa | "Market time: … · UTC", "Uploaded image · bukan data live", "Historical chart data", label "Invalidation"/"Feedback" | Campur Inggris | "Waktu pasar (UTC)", "Gambar unggahan · bukan data live", "Data chart historis", "Batal bila", "Umpan balik" |
| 8 | Jawaban konsep (`8bcf3ce3`) | Tiga section: definisi, perbedaan, contoh; "Keduanya …" dua kali; kesimpulan baru di paragraf kedua | Inti tidak di kalimat pertama | Satu kalimat inti di awal, lalu poin singkat |
| 9 | Jawaban berita (`0c98b158`) | Pembuka "berubah arah: melemah, lalu menguat, dan kembali naik"; kalimat kedua tidak informatif; satu SUMMARY menggabungkan dua sumber; "pemilihan/pemilu paruh waktu" | Lihat WORK-NEXT perapian kecil | Contoh di bawah |

### Contoh sebelum/sesudah (dari turn tersimpan, belum diimplementasikan)

**Turn `8bcf3ce3`, "Jelaskan perbedaan support dan resistance"**

Sebelum (inti di paragraf kedua, tiga blok):
> Support adalah area harga tempat tekanan beli sebelumnya cukup kuat … Resistance adalah area tempat tekanan jual …
> Perbedaannya terutama pada arah gerak yang sedang diuji: … Keduanya lebih tepat dipahami sebagai zona … Keduanya juga tidak menjamin …
> Contoh hipotetis: jika harga berulang kali turun ke suatu zona lalu memantul …

Sesudah (inti dulu, satu kesimpulan):
> **Support menahan penurunan, resistance menahan kenaikan. Keduanya zona, bukan angka pasti, dan bisa ditembus.**
> - Support: area di bawah harga, tempat tekanan beli sebelumnya kuat.
> - Resistance: area di atas harga, tempat tekanan jual sebelumnya kuat.
> - Contoh: harga berulang kali memantul dari zona yang sama → zona itu bisa dibaca sebagai support. Tinjau ulang bila harga bertahan di sisi seberangnya, bukan hanya menembus sesaat.

**Turn `0c98b158`, "Berita terbaru silver"**

Sebelum (pembuka umum, judul berulang lima kali, ketidakpastian lima kalimat, biaya dan ISO di ringkasan panel):
> **Kesimpulan dan fakta dari sumber** Hasil yang ditemukan menggambarkan pergerakan silver yang berubah arah: melemah, lalu menguat, dan kembali naik; rentang waktu publikasi laporan belum terverifikasi. Laporan-laporan menyebut harga XAG/USD dan pergerakan intrahari yang berbeda.
> **Kesimpulan dan fakta dari sumber** … (empat kali lagi)
> Ketidakpastian: Rentang waktu publikasi laporan belum terverifikasi; … Urutan rinci … Tanggal halaman dapat berarti … Sebagian atau semua sumber tidak mencantumkan zona waktu … Jawaban ini hanya memakai judul dan cuplikan …

Sesudah (angka dan tanggal dari sumber yang sama):
> **Kesimpulan:** laporan terbaru (tanggal halaman 5 Nov) menyebut silver sekitar $53,10 pada sesi Asia Kamis, setelah turun pada Selasa dan Rabu pagi lalu naik saat sesi Eropa Rabu. Harga di laporan bukan harga saat ini.
> - Selasa: tekanan jual mendorong silver kembali dekat terendah pekan sebelumnya. (Sumber 5)
> - Rabu sesi Asia: sekitar $49,20, dekat terendah setahun $48,62. (Sumber 1)
> - Rabu sesi Eropa: naik hampir 4% ke sekitar $51,85 setelah hasil pemilu sela AS. (Sumber 3)
> - Rabu, hari itu: reli ke $52,00 di tengah imbal hasil lebih rendah dan dolar melemah. (Sumber 2)
> - Kamis sesi Asia: sekitar $53,10, hari kedua naik. (Sumber 4)
>
> **Kemungkinan kaitan:** pemilu sela AS dan dolar yang melemah mungkin berkaitan; cuplikan tidak memastikan sebabnya.
> *Waktu terbit belum terverifikasi; ringkasan hanya dari judul dan cuplikan pencarian.*
> ▸ Detail pencarian: dicari 5 Nov 14.59 WIB, jendela 72 jam, biaya pencarian USD0,005, daftar sumber.

Perubahan ini butuh prompt dan tampilan, dan perilaku model nyatanya perlu dievaluasi; validator tidak perlu ditambah.

## 6. Rencana rilis publik ringkas

1. **Keputusan owner** (bagian 7).
2. **Paket A (engineering, tanpa membuka akses):** membership akun terverifikasi di balik flag, kuota per akun, plafon bulanan global, pengganti expiry, approval `PUBLIC_BETA`, versi prompt per turn, dan pemeriksaan email Auth. Regression, CI, review, rilis dengan flag mati.
3. **Paket B (teks):** inventaris bagian 5. Prompt dan tampilan, dengan eval offline lalu satu percobaan nyata.
4. **Beta undangan:** allowlist beberapa akun baru, flag nyala, pantau biaya per akun dan plafon selama 1–2 minggu.
5. **Publik:** signup terbuka atau per domain, alert biaya aktif, kill switch teruji; rollback = flag mati atau kembali ke mode UUID.

Expiry Production saat ini 11 Nov 11:22 UTC dan batas 21 hari sudah terpakai; tanpa paket A, perpanjangan berikutnya butuh migration lagi.

## 7. Keputusan yang masih diperlukan

1. **Angka:** kuota per akun (teks, gambar, berita; per hari/bulan), biaya per akun, dan plafon global bulanan.
2. **Siapa yang bisa mendaftar:** undangan (allowlist), domain tertentu, atau terbuka.
3. **Periode setelah 11 Nov:** perpanjang beta lama sementara (butuh migration) atau tunggu paket A.
4. **Anggaran dan penyedia:** sumber dana plafon bulanan; Brave tetap pada kredit gratis atau paket berbayar.
5. **Ketentuan dan privasi:** teks consent dan kebijakan untuk pengguna umum (sekarang ditulis untuk beta dan batas bersama).

Belum diperiksa dalam audit ini: batas pengiriman email Supabase Auth (SMTP) untuk signup publik, dan perilaku billing nyata di dashboard OpenAI/Brave.
