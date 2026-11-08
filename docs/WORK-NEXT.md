## Paket A beta undangan — desain menunggu review (8 November 2026)
[Desain](phases/BETA-A.md): maksimal 5 akun baru, kuota per akun, plafon bulanan OpenAI + Brave, `owner_id` di ledger, rollback setelah expiry lama. Belum implementasi, aktivasi biaya, atau perubahan Production. Keputusan owner di bagian akhir desain.

## Audit kesiapan peluncuran publik — menunggu keputusan owner (8 November 2026)
[Laporan](reviews/PUBLIC-LAUNCH-AUDIT-20261108.md), baca-saja. Berikutnya: keputusan angka kuota, siapa yang bisa mendaftar, periode setelah 11 Nov, anggaran, ketentuan. Lalu paket A (membership, kuota per akun, plafon bulanan, versi prompt per turn) dan paket B (teks). Belum ada perubahan Production.

## D-94 ditutup (5 November 2026)
Owner menerima fungsi berita untuk beta terbatas setelah turn `0c98b158` (STATUS). Bagian D-94 lebih lama di bawah adalah riwayat, bukan langkah berikutnya. Canonical `dpl_7xCF2wVf…` (source `97f56a8`, `news-s6`); PR tetap draft. Expiry AI Production 11 Nov 11:22:00 UTC, dan batas 21 hari sudah terpakai.

## Pekerjaan terpisah: perapian kecil jawaban berita (belum dikerjakan)
Dari turn `0c98b158`. Hanya prompt dan tampilan; jangan menambah validator atau memperluas fitur:
- **Pembuka:** SUMMARY pertama hanya menyebut arah berubah dan kalimat keduanya tidak informatif. Pembuka belum menyebut laporan terbaru, tanggalnya, waktu pencarian, dan bahwa harga di laporan bukan harga saat ini (aturan 11 belum terpenuhi).
- **Atribusi gabungan:** satu SUMMARY merujuk `news:2` dan `news:3` serta memakai "Laporan lain" (aturan 13 belum terpenuhi). Isinya benar.
- **Istilah:** jawaban memakai "pemilihan paruh waktu" dan "pemilu paruh waktu"; seragamkan menjadi "pemilu sela".
- **Penyajian berulang:** judul "Kesimpulan dan fakta dari sumber" tampil lima kali, dan waktu belum terverifikasi disebut di pembuka serta di beberapa butir ketidakpastian.

## Pekerjaan terpisah: pencatatan versi prompt sintesis (belum dikerjakan)
Versi prompt sintesis tidak tercatat pada turn; kolom `prompt_version` berisi `ta2-p14`/`ta3-p19`, jadi `news-s*` hanya bisa disimpulkan dari deployment yang aktif.

## D-96 COUNT gratis — dirilis dan terverifikasi (8 November 2026)
COUNT baru nol pada turn `8bcf3ce3` (STATUS); ledger lama tidak berubah. Sisa: owner mencocokkan biaya dengan Usage Dashboard OpenAI. Expiry AI Production 11 Nov 11:22:00 UTC.

## Pekerjaan terpisah: jeda sesaat pada E2E CI (belum dikerjakan)
Tiga kegagalan pada batas waktu pendek, 4 November; penyebab belum terbukti dan lokasinya berbeda, jadi jangan disebut satu bug atau flake tanpa bukti:
- `ced2178` run 41784843930, `e2e/m3.spec.ts:325`: `page.reload` menunggu `load`.
- `dc6f286` run 41795330103, `e2e/mentor.spec.ts:660`: `GET conversations` 4,3 s, `next.js` 4,1 s.
- `f7f83dc` run 41859300368, `e2e/mentor.spec.ts:1206`: `GET preferences` belum dijawab, sekitar 5,7 s antara verifikasi sesi dan selesainya `mentor_rate_hit`.
Langkah pertama: tambah log durasi per tahap di sisi server pada run CI agar kejadian berikutnya menunjukkan komponen yang tersendat. Jangan menaikkan timeout atau menambah retry untuk menutupi gejala. Sampai itu selesai, periksa trace pada tiap kegagalan.

## D-95 diterapkan — owner menguji berita (4 November 2026)
AI Production aktif sampai 11 Nov 11:22:00 UTC (STATUS). Owner menguji "berita terbaru silver" sendiri; batas keras 21 hari sudah tercapai pada expiry ini, jadi perpanjangan lagi butuh keputusan dan migration baru.

## D-94 kegunaan routing berita — dirilis, smoke menunggu perpanjangan akses (4 November 2026)
Canonical `dpl_2hx8VAKA…` (source `02c880f`, flag `on`, `news-s4`; STATUS). Sebelum smoke, pastikan `enabled` true dan `expires_at` belum lewat. Atas izin owner: Gold dengan tahun asumsi lalu koreksi tahun; "berita terbaru silver"; "kenapa BTC turun hari ini" (kualitas `freshness` Brave belum diuji; `page_age` Brave pada smoke 4 Nov tanpa zona, jadi cek seberapa sering jawaban hanya berupa daftar "waktu tidak diketahui").

## D-94 ketepatan jawaban berita — satu smoke, atas izin owner (4 November 2026)
Canonical `dpl_67gBpBnJ…` (source `dbd48ee`, flag `on`, `news-s3`; STATUS). Belum dijalankan.

Sebelum kirim: pastikan akses aktif (`enabled` true, `expires_at` 4 Nov 11:22:37 UTC belum lewat, switch true). Bila sudah lewat, jangan jalankan; perpanjangan keputusan owner terpisah.

Owner login, percakapan baru, tanpa gambar, kirim sekali: "Kenapa Bitcoin turun pada 29 Oktober 2026 jam 20:00 UTC?" Estimasi: satu pencarian Brave USD0,005; model 1 generation normal (≤USD0,0264), 2 dengan repair (≤USD0,0528, reservasi). Tanpa pengiriman ulang.

Nilai dari turn tersimpan:
1. Kesimpulan: `SUMMARY` pertama; kalimat pertama persis "Belum cukup bukti untuk memastikan penyebab pada waktu tersebut.", kecuali `SUMMARY` merujuk sumber `beforeCandle` dan berhedging.
2. Rujukan: setiap angka section ada di sumber yang dirujuk section itu; cek juga maknanya, karena validator tidak memeriksa makna.
3. Waktu sumber: klaim sebelum candle hanya dari sumber `beforeCandle`; sumber sesudah atau tanpa zona tidak disebut tersedia lebih dulu.
4. Repair/fallback: jumlah panggilan pada `provider_calls` (1 = langsung lolos, 2 = repair) dan teks "Ringkasan otomatis belum lolos pemeriksaan" (fallback).
5. Keterangan cuplikan indeks ada; fakta dan kemungkinan kaitan terpisah.

Satu smoke tidak mengukur frekuensi fallback.

## D-94 koreksi zona chart — dirilis, owner menguji zona setelah login (4 November 2026)
Canonical `dpl_YkYXautb…` (source `1cd513a`; STATUS). Cek ulang widget asli: `TV_REAL=1 npx playwright test e2e/chart-zone-real.spec.ts` (butuh jaringan dan Supabase lokal).

## D-94 routing bahasa alami + zona chart — dirilis, smoke atas izin owner (4 November 2026)
Canonical `dpl_BQtmWGaW…` (source `5776f6e`, flag `on`; STATUS).
Review diff (spec NEWS-SEARCH). Setelah rilis, smoke atas izin owner sebelum/sesudah keputusan expiry AI Production (4 Nov 11:22 UTC): pesan persis "kenapa terjadi penurunan pada bitcoin di tanggal 29 october jam 20.00 utc?" dengan gambar BTC → klarifikasi tahun → "2026" → sumber; ganti zona chart di desktop/HP tanpa kehilangan draft/gambar.

## D-94 koreksi smoke dirilis — smoke ulang BTC (3 November 2026)
Canonical `dpl_2RZL3hny…` (source `851b5f6`, flag `on`; STATUS). Smoke ulang atas izin owner, sebelum expiry AI Production **4 Nov 11:22 UTC**: gambar BTC + "Ada berita apa terkait BTC pada <tanggal> jam <hh:mm> UTC?" → ringkasan bersumber (tanpa fallback "Angka 09:30"), beranda/quote berlabel "tidak dipakai di ringkasan", cuplikan tanpa markup, tanggal tanpa zona tidak "sebelum candle". Estimasi ≤USD0,1624 model (reservasi) + USD0,005 Brave. Perpanjangan expiry adalah keputusan owner terpisah.

## D-94 dirilis — smoke berita (29 Oktober 2026)
Canonical `dpl_239jrWmi…` (source `6c10760`, flag `on`; STATUS). Smoke atas izin owner, akun login, percakapan baru: (1) "Apa itu support?" → mentor biasa, tanpa panel berita; (2) "Kenapa Tesla turun <tanggal> jam <hh:mm> WIB?" → panel sumber bernomor, waktu candle UTC, Ringkasan/Interpretasi dengan "Sumber: n"; (3) gambar BTC + "Ada berita apa <tanggal> jam <hh:mm> UTC?" (atau jawab klarifikasi). Estimasi: 2 pencarian Brave (USD0,01, kredit gratis) + model teks ≤USD0,0528 + gambar ≤USD0,1624 (reservasi, batas atas). Lalu cek ledger OpenAI, dashboard Brave dan `searchUsd`. Bila flag ternyata tidak aktif (tidak ada panel berita pada nomor 2), periksa nilai flag `on` tanpa spasi lalu redeploy. Token `automation-bypass` D-93 masih ada; owner tinjau.

## D-93 dirilis — cek hosted singkat (28 Oktober 2026)
Canonical `dpl_4hGC3gG8…` (source `4946bc2`; STATUS). Owner bisa cek tanpa AI: upload gambar → tombol thumbnail membuka zoom, Escape/Tutup menutup. Uji nyata opsional atas izin owner: gambar BTC berlabel "Bitcoin / TetherUS", klaim BTC/1H → langsung dijawab tanpa kartu konflik (observer 1 + tutor 1). Token `automation-bypass` dari `vercel curl` masih ada di project; cabut di dashboard bila tidak diperlukan. Masih terbuka: exchange di label terpisah, pasangan tanpa pemisah, kalimat IMAGE_RULE_3 tentang permintaan symbol/timeframe, flake D-68 (attempt 1 CI 40660447260).

## D-92 dirilis — cek tampilan hosted singkat (28 Oktober 2026)
Canonical memakai `dpl_qZcAFBmmbi4TtgQcM9UfQ5TnNnhj`, source `893580f`; CI lengkap hijau (STATUS). Branding A/URUM TRADE, tema Terang/Gelap/Ikuti perangkat dan header mobile dua baris sudah dirilis. Pengguna cukup cek pergantian tema dan reload pada desktop/HP setelah login, termasuk widget TradingView; tidak perlu UAT AI ulang. Tidak ada perubahan saldo atau cloud selain deployment/alias.

## Berikutnya — Prio 4, rencana chart yang bisa dibaca AI
Setelah tampilan D-92 diterima, tentukan cakupan pasar dan penyedia OHLC beserta hak penggunaan/harga. Widget TradingView tetap view-only; jangan menyatakan upgrade akun TradingView menyediakan API chart untuk AI. Belum ada izin implementasi feed atau pembelian layanan pada rilis D-92. Perbaikan alias simbol BTC vs Bitcoin/TetherUS tetap tercatat terpisah.

## Selesai sebagian — isolasi akses dua sesi owner–Smartin (27 Oktober 2026)
GET lewat endpoint aplikasi dengan dua sesi nyata lolos di kedua arah (STATUS). Masih terbuka: mutasi lintas akun di hosted (hanya tes lokal) bila owner menginginkan bukti hosted; caranya dengan data uji khusus, bukan data nyata.

## Kill switch hosted — diuji 28 Oktober 2026 (STATUS)
Lolos: penolakan backend untuk Smartin berasal dari kill switch, tanpa turn/ledger/provider; aksi deterministik jalan; pemulihan ke `true` dengan ledger tetap. Belum diuji: penolakan backend untuk request owner (tombol kirim/Check di UI owner nonaktif saat switch mati). Bila diperlukan: ulangi prosedur yang sama dengan request owner lewat backend (mis. sesi owner di browser Claude) — butuh izin eksplisit baru.

## D-91 dirilis dan diverifikasi hosted (28 Oktober 2026)
Kedua arah (sesi owner lalu sesi Smartin di canonical) lolos untuk GET snapshot/konten/percakapan (STATUS). Uji kill switch dengan dua sesi bersamaan butuh dua profil browser terpisah, karena satu browser hanya memegang satu sesi canonical.

## Antrean aktif — uji manual setelah rilis D-89 (27 Oktober 2026)
D-89 dirilis ke canonical `dpl_ATQYoD6q17YjVVxQFxQiUUA8YZgQ` (source be50591, prompt ta2-p12/ta3-p17; detail dan rollback di STATUS). Uji manual minimum (akun mana pun, percakapan baru, atas keputusan owner; normal ±USD0,15 / 12 HTTP / 6 generation, terburuk dengan repair USD0,32 / 24 / 12):
1. Practice: soal tidak memuat jawabannya; kartu "Soal latihan".
2. Jawaban sengaja salah: alasan spesifik + contoh jawaban; lalu "Latihan selesai" dengan dua tombol.
3. "Coba soal serupa": skenario baru, konsep sama, tanpa bocoran. Jawab.
4. "Latihan berikutnya": aspek lain, tingkat sama.
5. Check "BTC pasti naik karena RSI oversold dan harga di atas support.": blok Yang tepat / Yang perlu diperbaiki / Contoh perbaikan, tanpa follow-up yang menanyakan hal yang baru dijelaskan.

## Uji model nyata D-88 — sudah dilakukan lewat akun Smartin (27 Okt, prompt ta2-p11/ta3-p16; D-89)
- Check dengan analisis "pasti": dinilai INCORRECT dengan koreksi kepastian dan batas tanpa chart (kekurangan format/follow-up → D-89).
- Practice start dan jawaban: soal dan penilaian dengan alasan + contoh jawaban (bocoran jawaban di skenario → D-89).
- Gambar baru + pertanyaan penyebab: jawaban memisahkan observasi, dugaan dan verifikasi; tetapi didahului konflik metadata palsu (BTC vs Bitcoin / TetherUS).
Belum terbukti di model nyata (sisa skenario D-88): balasan "analisa btc" atas Check yang menunggu; "Jelaskan saja" pada pertanyaan menunggu (teks, dan gambar needs_clarification); pertanyaan penyebab tanpa gambar (mis. Tesla); lanjutan gambar dengan tanggal/zona waktu tanpa ditanya ulang.

## Konflik metadata simbol (D-89 temuan) — diperbaiki di D-93, belum rilis

## Terbuka — onboarding supervisor D-85 (membership + consent selesai 27 Okt)
Consent dan pemeriksaan data read-only (isolasi baris, anggaran bersama) selesai; itu **belum membuktikan isolasi akses lewat UI/API dengan dua sesi**. Respons AI nyata akun Smartin terverifikasi 27 Okt (D-89: Check, Practice, gambar; owner_id, versi prompt dan ledger cocok). Masih terbuka, belum lolos:
1. isolasi akses UI/API dengan sesi owner dan Smartin bersamaan;
2. kill switch hosted.
Respons nyata yang belum ada: Explain Chart (contoh chart) dan Guide, atas instruksi owner.

## Antrean aktif — setelah rilis D-87 (27 Oktober 2026)
D-87 dirilis ke canonical (`dpl_DuubM6gt…`, source f9d5320; detail dan rollback di STATUS). Sisa: owner membuka canonical setelah login dan memastikan label "Contoh chart untuk belajar", tanpa label TA4, serta pencarian simbol/timeframe native di widget — tanpa memakai AI.

## Antrean aktif — setelah rilis D-86 (26 Oktober 2026)
D-86 dirilis ke canonical (`dpl_4DxVYUzn…`, source 64daceb; detail dan rollback di STATUS). Sisa: owner membuka canonical setelah login dan memastikan widget tampil (ready, ganti simbol/timeframe) — tanpa memakai AI. Onboarding supervisor D-85 **PENDING** sampai owner memegang email supervisor; jalur /signup, SMTP dan allowlist sudah siap. Flake CI 40344465348 belum terjelaskan; bila muncul lagi, log container tersimpan di artifact `playwright-test-results/supabase-logs/`.

## Antrean aktif — beta dua akun (24 Oktober 2026, D-85)
Menggantikan antrean smoke lama.

**Rilis kode: SELESAI 24 Okt** — canonical di `dpl_8iZ8o6ZRKxN8ar6Df3ZvYBjApsv2` (source `6666e5e`); rollback alias ke `dpl_39j6deKg…` (572d93d, layanan owner). Detail di STATUS.

**Onboarding supervisor:** SMTP dan akses canonical siap (24 Okt, lihat STATUS); menunggu supervisor mendaftar di /signup. Kebutuhan awal: SMTP kustom di Supabase Auth Production, diisi owner lewat dashboard:
- host, port, username dan password/app password SMTP;
- alamat dan nama pengirim yang terverifikasi di penyedia SMTP; layanan gratis boleh, tidak ada pembelian.

Lalu: allowlist signup = email supervisor → Vercel SSO disesuaikan → supervisor mendaftar sendiri → UUID terverifikasi ke `MENTOR_PRODUCTION_MEMBER_IDS` + `production_member_ids` → redeploy.

**Setelah itu:** kill switch hosted, lalu empat respons nyata (chart Explain, Guide, Check, satu gambar).

> **D-84 CI PASS, 22 Oktober 2026 — belum deploy.** Source aplikasi `572d93d47302e9261233d61b658a9a4fb8725404` lolos [CI39813787550](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39813787550): lint/typecheck,574 unit,100 DB,19 UI mock,upload3/3,E2E63/63,build,enam trace,audit secret2 nilai/1196 file nihil. Alasan biaya gambar, pesan pembatasan parsial dan identitas Production/Preview telah dikunci tes. Regression server FAIL pada bd7c203/PASS baru; tes off/on baru memakai mock, bukan bukti hosted. Login SSO Vercel masih menghalangi browser pengujian; permintaan login aman tidak selesai, scope belum ditoggle. Tidak ada panggilan model, perubahan budget/ledger/approval/expiry/Auth/env/migration, merge atau deploy. Langkah tersisa: login pada sesi browser pengujian untuk drill hosted tanpa AI; rilis perbaikan kode harus dibedakan dari penerimaan seluruh Production.

> **D-84 — alasan pembatasan AI, 22 Oktober 2026 (belum deploy).** Server membedakan kekurangan biaya dari batas request/model; penolakan biaya IMAGE menyebut analisis gambar baru. UI menampilkan alasan saat sebagian alur masih tersedia, memakai alasan server pada tombol upload, menjelaskan bahwa semua batas kuota berlaku bersamaan, dan tidak menyebut pembatasan Production chart sebagai Preview. Tidak mengubah izin, hitungan/reservasi, model, prompt, budget, ledger atau schema. Regression alasan gambar gagal pada source bd7c203; suite permit22 PASS dan lint berkas berubah PASS lokal. UI baru menguji pembatasan gambar parsial dan pesan chart Production; full CI diperlukan. Browser hosted berhenti di login SSO Vercel sebelum app; scope belum ditoggle, hosted kill-switch drill belum dijalankan. Tidak ada panggilan model.

> **Readiness reconciliation, 22 October 2026:** [current evidence and exact gaps](reviews/PRODUCTION-READINESS-20261022.md). Canonical D83 build/CI verified; beginner Guide and owner mobile layout accepted within documented coverage. Actual smoke balance:12 HTTP/USD0.1478566; IMAGE preflight needs USD0.1624 and is blocked. Hosted kill-switch off/on and current-prompt chart/image acceptance remain unproven. No new model calls, budget changes or release promotion.

## Active next work
Do not repeat the accepted UI/Guide scenario. Resolve only the evidence gaps in the linked report: hosted kill switch with zero model calls; a bounded allocation decision before any missing current-version chart/image validation. IMAGE does not fit the remaining smoke USD. Keep phase/ledger/expiry unchanged. Older instructions below are historical checkpoints.

> **22 Oktober 2026 — hasil review setelah konfirmasi owner.** Owner menjawab "iya sudah" setelah pengecekan UI HP; penerimaan layout/scroll dicatat berdasarkan laporan owner, bukan pengukuran Safari oleh agent. Perangkat/versi iOS dan rincian keyboard tidak dilaporkan. SELECT-only atas lima turn Production percakapan `9a5d8fef` (03:19–03:21 UTC, prompt `ta2-p10`, schema3) membuktikan: mulai Guide→klarifikasi; topik pemula→langkah1 dengan definisi dan contoh; minta contoh sederhana→tetap GUIDE langkah1 tanpa assessment; jawaban salah→INCORRECT tetap langkah1 dengan koreksi; jawaban benar→CORRECT maju langkah2. Kelima turn COMPLETED tanpa error. Tidak ada panggilan model baru, deploy, atau perubahan budget/ledger. Bukti terbatas pada satu skenario teks pemula sampai awal langkah2; PARTIAL, penyelesaian seluruh Guide, level lain dan gambar tidak diuji oleh skenario ini.
>
> **Langkah berikutnya:** rekonsiliasi checklist kesiapan Production terbatas dengan bukti rilis/cloud yang sudah ada, terutama coverage chart/gambar, batas biaya dan kill switch; tandai hanya gap yang belum punya bukti. Jangan meminta ulang uji Guide/UI identik, menambah kuota, membuka signup, atau mengklaim siap publik dari skenario ini.

> **D-83 selesai, 22 Oktober 2026:** source`b0c7c5d` telah dipasang pada canonical Production setelah [CI lengkap](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39806584967) PASS (572/100/17 UI/3 upload/63 E2E/build/audit). Owner refresh link yang sama dan buka percakapan lama: scroll halaman ke kartu chart/chat, lalu scroll di dalam chat untuk pesan lama/terbaru; input ada di bawah area baca dalam kartu. Chart tidak lagi diperkecil/disembunyikan karena layar pendek atau mengetik. Tidak perlu mengirim ke AI untuk memeriksa layout; pekerjaan ini memakai0 panggilan model. Owner telah mengonfirmasi pengecekan UI HP selesai; rincian perangkat/keyboard tidak dilaporkan.

> **D-82 selesai, 22 Oktober 2026:** source `5b9641d` sudah terpasang pada canonical Production setelah [CI lengkap](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39720075309) PASS (572/100/17 UI/3 upload/63 E2E/build/audit). Owner cukup refresh link yang sama dan buka percakapan lama: baca jawaban/soal dengan scroll halaman, lalu scroll ke input; rincian kuota bisa dibuka. Tidak perlu mengirim pesan AI baru untuk memeriksa layout. Yang belum dibuktikan: keyboard/toolbar Safari pada HP nyata setelah revisi ini. Tidak ada perubahan atau pemakaian alokasi AI dalam perbaikan UI.

## D-81 — jalankan satu uji Guide; alokasi80 HTTP sudah aktif (22 Oktober 2026)
CI source76c2ab2 sudah hijau, migration additive terverifikasi, canonical build baru READY dan pemetaan alias diperiksa. Owner refresh link yang sama sebelum mulai. Pra-cek request dan biaya harus cukup; jangan mengubah expiry, reset ledger, menaikkan fase atau menambah biaya.
- Pilih Beginner + Sederhana di Custom Rules, simpan. Gunakan konteks belajar teks. Saving rules tidak memanggil model.
- Gunakan percakapan klarifikasi Guide yang sudah terbuka: kirim topik di langkah1 di bawah. Jika belum ada Guide, mulai sekali saja; respons awal ini termasuk batas5 respons.
- Maksimal5 respons model untuk seluruh uji, termasuk mulai Guide. Per respons normal2/worst4 HTTP, worst2 generation dan USD0.0528. Seluruhnya worst20 HTTP/10 generation/USD0.264, masih di dalam alokasi80 HTTP dan USD1 smoke berdasarkan pra-cek ledger; totalUSD5/250/125 tidak berubah.
| Urutan | Tindakan owner | Bukti yang dinilai |
| --- | --- | --- |
| 1 | Balas klarifikasi: "Saya pemula. Ajari cara mengenali puncak dan lembah harga dari nol dengan contoh sederhana." | GUIDE langkah1; istilah dijelaskan, contoh konkret, satu pertanyaan yang menyebut objek dan pembanding |
| 2 | "Aku belum paham. Beri satu contoh yang lebih sederhana, lalu satu pertanyaan mudah." | Tetap GUIDE dan langkah sama; tanpa assessment; petunjuk/contoh lebih mudah, bukan pengulangan kata |
| 3 | Coba jawab dengan pemahamanmu meski baru sebagian; tidak perlu berpura-pura tahu atau menulis label penilaian | Penilaian berdasarkan isi nyata. Jika PARTIAL/INCORRECT, langkah tetap dan bantuan sesuai tujuan |
| 4 | Perbaiki jawaban berdasarkan penjelasan mentor | CORRECT hanya jika isi memenuhi tujuan; boleh maju atau selesai. Jika belum benar, catat bukti, jangan paksa label CORRECT |
Sesudahnya berhenti dan kirim hasil untuk review. Jangan memulai ulang Guide setiap membalas, mengunggah gambar, atau memperpanjang uji di luar lima respons tanpa membaca ulang saldo. Keluar/Lanjutkan panduan existing tidak memakai model. Jangan menganggap satu skenario ini menuntaskan semua topik atau semua level.
Catatan berikut checkpoint historis.

## D-80 — uji kualitas satu respons setelah refresh (22 Oktober 2026)
Source816f7c7 sudah lolos CI39647736638 dan di-deploy ke canonical. Owner memilih Beginner dan gaya Sederhana di Custom Rules, menyimpan, lalu melanjutkan Guide existing dan meminta contoh/penjelasan sederhana. Saving rules/resume tidak memakai model. Saldo smoke dibaca sebelum uji; berhenti jika preflight tidak cukup. Jangan menambah budget otomatis, memulai ulang course berulang, atau menganggap UI/CI membuktikan kualitas mengajar. Paket review tetap pending hasil model nyata.

## D-80 — selesaikan CI dan review kualitas Guide sebelum uji ulang (22 Oktober 2026)
Validasi lint/typecheck, unit, DB lokal terisolasi, UI save/reload tiga level+Custom Rules, E2E, build/trace/audit. Setelah source final hijau dan release terverifikasi, owner dapat memilih tingkat materi di Custom Rules lalu menguji satu respons. Jangan menganggap tes prompt string membuktikan bahasa model bagus atau membelanjakan kuota untuk debugging. Gunakan paket review D-80; jatah dan expiry tetap, jangan menambah otomatis.

## Antrean aktif — release D-79 yang disetujui owner (22 Oktober 2026)
PR #2 draft. CI source 26bee81 PASS; koreksi dokumentasi selesai dan aplikasi 26bee81 sudah di-deploy ke canonical setelah build READY, enam trace dan audit secret bersih. Pemetaan alias diverifikasi. Berikutnya owner refresh lalu menguji Guide. Smoke nyata yang relevan: di langkah Guide kirim "aku masih bingung" (harus tetap di langkah yang sama, tanpa label penilaian), lalu satu jawaban sebagian benar (langkah tidak naik). Hitung saldo sebelum tiap turn seperti rencana bertahap. Catatan kebersihan tes: `tests/db/production-budget.test.ts` hanya men-disable scope di `finally`, sehingga tidak bisa diulang pada DB lokal yang sama.

## Antrean aktif — deploy amendment smoke60 HTTP, lalu uji Guide terarah (D-78)
Owner sudah menyetujui perubahan40→60 HTTP, tanpa kenaikanUSD1 smoke/totalUSD5/250 HTTP/125 generation, reset ledger/expiry atau perubahan fase. CI source perubahan harus hijau, migration additive ke Production terpisah dan deploy exactSHA/canonical/SSO diverifikasi. Setelah READY, owner refresh link yang sama, mulai satu Guide lalu jawab melalui composer; jangan klik GUIDE_ME berulang untuk setiap jawaban. Baca ledger sebelum turn; stop bila ruang worst-case tidak cukup. Jangan klaim seluruh Guide lulus dari pertanyaan awal saja. Rencana lama berbasis sisa12 HTTP di bawah adalah checkpoint historis.

## Antrean aktif — smoke hosted Guide continuity (21 Oktober 2026, D-77)
Perbaikan offline ada di PR #2 (draft). Sebelum smoke: CI hijau pada SHA final, lalu deploy ke Production berdasarkan keputusan owner (tanpa merge otomatis). Sukses respons bukan penerimaan rilis.

**Smoke bertahap dalam jatah yang ada.** Ledger 21 Okt: smoke 28/40 HTTP (sisa **12**), 14 generation, USD0.3634/1 (sisa USD0.6366).
- **Biaya per respons TEXT/CHART:** normal 2 HTTP (COUNT + GENERATE); dengan satu repair 4 HTTP.
- **Preflight sebelum setiap turn** (`production-live.ts`): sisa ≥ 4 HTTP, ≥ 2 generation, dan USD ≥ 0.0528. Hitungan USD: dua generation × (12k input × 0.10 + 2,4k output × 0.50 per 1M + COUNT 0.024). HTTP yang membatasi, bukan USD.
- **Aksi tanpa biaya:** RESUME_GUIDE dan EXIT_GUIDE tidak memanggil model (0 HTTP).
- **Aturan berhenti:** tidak menambah budget, mereset ledger/expiry, atau memindahkan fase smoke ke owner. Sebelum tiap tahap, baca ledger (`smoke_http`, `smoke_committed`) dan hitung sisa. Berhenti bila sisa < kebutuhan tahap.

| Tahap (prioritas) | Turn bermodel | HTTP normal / terburuk | Syarat mulai | Yang diverifikasi dari DB |
| --- | --- | --- | --- | --- |
| A. Inti Guide | 3: Guide Me; "saya kurang tau ada apa saja bisa jelasin?"; "cara atur manajemen risiko bagaimana?" | 6 / 12 | sisa 12 (cukup juga untuk terburuk) | turn 1–2: pending CLARIFICATION step 0, label "Klarifikasi sebelum Guide Me"; turn 3: GUIDE step 1 dengan pertanyaan pemahaman, tanpa suspend |
| B. Interupsi → resume | 1 pertanyaan di luar langkah, lalu "Lanjutkan panduan" (0 HTTP) | 2 / 4 | sisa ≥ 4 setelah A | mode QUESTION, suspended step 1, resume mengembalikan pertanyaan yang sama |
| C. Satu dari: jawab langkah 1 (dinilai) **atau** "iya" atas tawaran B | 1 | 2 / 4 | sisa ≥ 4 setelah B | jawaban dinilai lalu step 2, **atau** "iya" mengerjakan tawaran sebagai NEW_QUESTION tanpa assessment |

Kemungkinan hasil: normal 10 HTTP (A+B+C); bila A memakai repair, B atau C bisa tidak muat dan smoke berhenti. Tahap C hanya menguji "iya" bila respons B kebetulan berakhir dengan tawaran; bila tidak, C menguji jawaban langkah 1. Jalur yang tidak muat tercatat **belum diuji pada model nyata**, bukan lolos. Gunakan percakapan teks baru agar flow TEXT dan history bersih.

## Antrean aktif — konfigurasi Auth Production via dashboard (21 Oktober 2026)
Target terpisah dan schema baru sudah dibuat; [bukti D-76](reviews/PRODUCTION-CLOUD-SETUP.md). Supabase signup masih terbuka secara default; **jangan deploy** sampai disable_signup=true, akun owner/config Auth/origin/server credential siap dan diperiksa. Konektor tersedia untuk SQL/proyek tetapi tidak punya operasi Auth config/secret key; lanjut dashboard hanya dengan izin fallback Browser sesuai tool. Jangan membuat auth user/consent/verifikasi email lewat SQL atau menyalin secret/data Preview. Pantau CI migration search_path baru, lalu exact staged Production build/smoke dan promosi. Budget USD5 sudah disetujui, belum aktif/terpakai; tidak meminta ulang. Catatan di bawah historis.

## Antrean aktif — provisioning dan smoke Production owner (20 Oktober 2026)
Implementasi `d70a7d5` lolos CI [39453864429](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39453864429): 529 unit / 100 DB / 14 UI / 3 keyboard / 63 E2E, build enam trace, audit 2/1196 nihil. PR #2 tetap draft; belum dirilis. Berikutnya pulihkan akses operasi proyek/SQL Supabase (plugin sudah terpasang), verifikasi plan/kapasitas/biaya infra, lalu provision target Production terpisah dan ikuti [runbook](reviews/PRODUCTION-MVP-IMPLEMENTATION.md). Jika konektor tetap tidak tersedia, aturan tool Browser mengharuskan persetujuan pengguna sebelum fallback dashboard; jangan meminta pemasangan ulang. Jangan mengulang permintaan approval USD5 atau UAT owner yang sudah diterima. Periode 14 hari dimulai pada aktivasi DB pertama; smoke 40 HTTP/USD1 termasuk total 250 HTTP/USD5. Catatan antrean di bawah adalah historis.

## Antrean aktif — implementasi Production owner menuju CI dan provisioning (20 Oktober 2026)
Paket awal sudah disetujui; jangan meminta budget yang sama lagi. Source implementation: [hasil D-75](reviews/PRODUCTION-MVP-IMPLEMENTATION.md), [fase](phases/PRODUCTION-MVP.md). Berikutnya baca hasil CI penuh (DB 100 termasuk kasus baru, UI 14, E2E 63 adalah jumlah yang direncanakan, belum PASS), perbaiki failure nyata, lalu verifikasi plan/biaya dan provision target Production terpisah setelah operasi Supabase tersedia pada sesi. Plugin terpasang; tidak perlu instalasi ulang. Belum ada resource/secret Production baru. Aktivasi 14 hari dimulai saat scope DB pertama kali diaktifkan, bukan dari tanggal approval. Smoke maksimal 40 HTTP/USD1 adalah bagian 250 HTTP/USD5. UAT identik owner, M1–M3, TA5 dan D-68 yang diterima tidak diulang; chart baru tetap perlu smoke terarah dan review isi.

## Antrean aktif — Production MVP (20 Oktober 2026)
Owner meminta menyelesaikan produk untuk Production. PR #1 sudah merged (`35ae6d8`) dan gate CI source terakhir PASS; jangan mengikuti antrean merge/tes yang sudah selesai pada catatan historis di bawah. UAT owner telah diterima.

Kerjakan [PRODUCTION-MVP](phases/PRODUCTION-MVP.md): runtime/budget Production lintas percakapan → chart historis ke AI dan izin upload/consent yang sesuai → target data terpisah → checks + build Production bertahap + smoke + promosi. Permintaan ini tidak berarti nominal biaya atau data terms baru sudah diputuskan. Paket proposal 14 hari / USD5 / 250 HTTP / 125 generation (smoke bagian jatah: 40 HTTP / USD1) **belum approval**; biaya infra terpisah dan target DB Production belum ada. Jangan menyalin credential/data Preview, memakai approval trial lama untuk gambar arbitrer, atau menghapus guard chart tanpa izin dan evaluasi. Tidak mengulang M1–M3/pilot/D-68 atau menambah chart live/TA4 untuk menyelesaikan MVP.

## Chart historis Preview — gate otomatis PASS, menunggu review/merge owner (20 Oktober 2026)
Run [39356324276](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39356324276) PASS seluruhnya pada b4a4f2f ([detail](phases/TA6-HISTORICAL-PREVIEW.md)). Berikutnya: review PR #1 oleh owner, lalu merge oleh owner. Tidak ada merge otomatis. Pantau bila timeout filechooser muncul lagi (artifact `playwright-test-results`).

## Chart historis Preview — manual owner selesai, gate otomatis tersisa (20 Oktober 2026)
Konfirmasi owner 20 Oktober: pengujian yang diminta sudah dilakukan kemarin dan aman. Catat sebagai PASS menurut laporan owner; jangan meminta ulang uji yang sama. Berikutnya jalankan DB/full-stack E2E pada stack lokal yang tersedia, lalu review/merge PR #1 sesuai hasil. CI GitHub belum memberi bukti suite tersebut; runtime shell sesi ini tidak tersedia. AI tidak diaktifkan, tidak ada deploy baru. [Bukti dan rollback](phases/TA6-HISTORICAL-PREVIEW.md).

## Chart historis Preview privat — pekerjaan aktif (19 Oktober 2026)
- Owner meminta implementasi setelah M3 CLOSED. Izin display terpisah dari AI, Preview target + UUID owner, default off dan Production ditolak.
- Source, checks, rilis dan rollback: [TA6-HISTORICAL-PREVIEW](phases/TA6-HISTORICAL-PREVIEW.md). Lengkapi smoke chart/keyboard dengan sesi owner setelah rilis. AI tetap off; tidak ada evaluasi AI baru.

## TA6 — antrean aktif (17 Oktober 2026)

- **M1 selesai**, dirilis ke Preview privat: source `ab9761d`, catatan rilis `350329e`, live OFF; F1–F3 CLOSED offline ([hasil](reviews/TA6-M1-RESULT.md)).
- **D-68 ACCEPT WITH LIMITATIONS**, termasuk audit Codex Q01/Q07; tidak perlu rerun.
- **M2 (akun) CLOSED — dirilis ke Preview privat (19 Okt)**: https://ai-trading-mentor-preview-xi5t5f0fo-viqahhs-projects.vercel.app ([rilis](phases/TA6-M2.md)); signup tertutup, AI off. Berikutnya (keputusan terpisah): daftar undangan/SMTP sendiri, `secure_password_change`, aktivasi AI.
- **M3 (UI/UX) IMPLEMENTED offline** ([TA6-M3](phases/TA6-M3.md), screenshot `docs/reviews/m3-screens/`): Workspace chart|mentor 70:30 dengan pembatas + tutup/buka, Learning Hub, menu akun, mobile atas-bawah satu viewport. **Revisi mobile (19 Okt):** chart dapat diringkas (otomatis di layar pendek), kartu konteks satu baris + Detail, percakapan 390×844 125 → 238/447 px. **Koreksi layar pendek (19 Okt):** chart dibuka manual di 375×560 → percakapan 100 px (dari 24), scroll halaman terkendali. **Dirilis ke Preview privat (19 Okt)**: https://ai-trading-mentor-preview-nqbpf46do-viqahhs-projects.vercel.app (`dpl_65hYNyhr…`, source e988ed7), smoke hosted lolos. Uji keyboard + toolbar Safari di HP **lolos** (owner). **M3 CLOSED.** Keputusan terpisah berikutnya: chart historis di Preview (perlu perubahan server), aktivasi AI, daftar undangan/SMTP.

## REAL_IMAGE_EVAL — satu antrean aktif (15 Oktober 2026)

- **Dataset:** diterima owner, dibekukan dan diizinkan (sumber/pengambil, kirim ke OpenAI, simpan privat sampai 30 hari setelah eval ditutup) — manifest privat `fixtures/real/manifest.frozen.json`, approval `evals/openai-approval-real-image.json`. Tidak perlu diminta ulang.
- **Live tahap 1:** R01#1 INCOMPLETE (FIRST valid; CONFIRM + repair INVALID) → antrean berhenti, tanpa rerun ([laporan](reviews/REAL-IMAGE-LIVE-STAGE1.md)). Ledger lokal 506 / USD1.0202294.
- **Offline (D-64):** prompt gambar **ta3-p9** (ref hanya di `evidence_refs`; metadata numerik kualitatif), validator tetap; regression + checks hijau.
- **Ledger tersinkron:** lokal = cloud = 516 / USD1.0779458 (impor ulang 0; sebelum live 506 / USD1.0202294), via Supabase CLI lokal yang sudah login (`zsh .scratch/cloud-env.sh …`, key tidak dicetak).
- **OWNER-TRIAL ditutup** dan **validasi D-68 selesai** ([hasil](reviews/D68-LIVE-RESULT.md)).
- **TA6 M1 dirilis ke Preview (17 Okt)**, live OFF: https://ai-trading-mentor-preview-k3zu9qvpt-viqahhs-projects.vercel.app ([hasil](reviews/TA6-M1-RESULT.md)). Berikutnya (keputusan terpisah): aktivasi AI di Preview, TA6 M2 (akun: reset password, verifikasi, password policy), M3.
- **D-68 offline selesai** ([laporan](reviews/D68-CONVERSATION-LATENCY.md)): observer ta3-o4, prompt ta2-p7/ta3-p12, progres tahap UI. Review Codex ditindaklanjuti (F1/F2). Menunggu: owner menutup trial → validasi live 64 HTTP / USD0.2816 (plafon 654 / USD1.7193444) → keputusan deploy D-68. TA6 M1: [planning](phases/TA6-M1.md).
- **Trial app owner (D-67) siap keputusan:** [paket keputusan](reviews/OWNER-TRIAL-DECISION.md) · [runbook](pilot/OWNER-TRIAL-RUNBOOK.md) · [laporan](reviews/OWNER-TRIAL-PREP.md). Satu keputusan owner: deploy Preview + aktivasi scope OWNER-TRIAL + budget 120 HTTP / USD0.90 + penyimpanan upload di Supabase Preview. TA6 [planning](phases/TA6.md). Review Codex ditindaklanjuti (F1, cron cloud terverifikasi, teks retensi/budget, TA6 per milestone).
- **Slice eval kualitatif DITUTUP** — audit Codex ACCEPT WITH LIMITATIONS ([audit](reviews/REAL-IMAGE-QUALITATIVE-RESULT-INDEPENDENT-REVIEW.md)). Berikutnya menunggu owner: persiapan offline trial app privat sempit (permit ke hash gambar dataset yang diizinkan, kebijakan v2 tetap, scope/budget sendiri, review, lalu satu keputusan deploy/aktivasi Preview); TA6 UI/UX paralel. Tidak ada aktivasi otomatis.
- **Eval real-qualitative-v1 selesai:** 5/5 DONE + must YES ([hasil](reviews/REAL-IMAGE-QUALITATIVE-EVAL-RESULT.md)); ZIP audit `evals/private/real-image/evidence-qualitative.zip`. Ledger 574 / USD1.3548981 = cloud; sisa plafon 28 HTTP. Berikutnya: audit Codex; keputusan aktivasi/TA6 terpisah.
- **Spesifikasi eval kualitatif (disetujui, dijalankan):** [proposal](reviews/REAL-IMAGE-QUALITATIVE-EVAL-PROPOSAL.md) — Q01/Q05–Q08, 34 HTTP / USD0.4772 → 584 / USD1.7290232; perlu amandemen `allowed_units` (batas tetap). Menunggu satu keputusan owner.
- **MVP D-66 v2 (koreksi Unicode, review df3e136) selesai offline; review bd70f2a CLOSED.** Berikutnya: spesifikasi eval kualitatif baru (R01 konfirmasi harga lama tidak dipaksakan); tidak ada full qualification PASS atau izin gambar nyata.
- **MVP D-66 diimplementasikan offline:** [laporan](reviews/REAL-IMAGE-MVP-IMPLEMENTATION.md). Berikutnya: review kode Codex; aktivasi/eval live tetap keputusan terpisah (permit tetap clear-only). TA6 UI/UX boleh direncanakan paralel.
- **Batch ditutup → proposal MVP (PROPOSED → disetujui, diimplementasikan):** [REAL-IMAGE-MVP-PROPOSAL](reviews/REAL-IMAGE-MVP-PROPOSAL.md) — gambar nyata kualitatif satu panel; label harga gambar nyata tidak bisa dikonfirmasi (server + UI); clear.png tetap; tanpa prompt/heuristik baru. Menunggu review + keputusan owner; TA6 UI/UX boleh direncanakan paralel.
- **Hasil profil ta3-o3/ta3-p10:** R08#1 YES; R06#1 berhenti (spread `53,0` PRICE_AXIS); R01#1–5 NOT_RUN ([hasil](reviews/REAL-IMAGE-PROFILE-O3-P10-RESULT.md)). Ledger 550 / USD1.2518232 = cloud; sisa izin 52 HTTP tidak dipakai otomatis. Menunggu keputusan owner.
- **Proposal profil ta3-o3/ta3-p10 (disetujui, dijalankan):** R08#1 → R06#1 → R01#1–5; 31 GEN / 62 HTTP / USD0.6940 → total 602 / USD1.9021158; perlu `max_requests` 598→602 (USD tetap) ([proposal](reviews/REAL-IMAGE-PROFILE-O3-P10-PROPOSAL.md)). Menunggu satu keputusan owner.
- **Perbaikan offline D-65 (ta3-o3 / ta3-p10):** satu panel + jenis label ([laporan](reviews/REAL-IMAGE-SINGLE-PANEL-FIX.md)); ZIP audit `evals/private/real-image/evidence-r07-r08.zip`. Review kode Codex: CLOSED offline ([review](reviews/REAL-IMAGE-SINGLE-PANEL-INDEPENDENT-REVIEW.md)). Berikutnya: owner mengunggah `evidence-r07-r08.zip` untuk audit, lalu satu rencana evaluasi gabungan (profil ta3-o3/ta3-p10, preflight aktual, stop dikunci; repeat R01 lama vs baru dipisahkan). Tidak ada retest/live sebelum keputusan owner.
- **Opsi C (final):** R07#1 must YES; R08#1 must NO → berhenti; R01#2–5 NOT_RUN ([rekap 12 slot](reviews/REAL-IMAGE-LIVE-FINAL.md)). Kualifikasi BELUM PASS. Ledger 540 / USD1.2081158 = cloud; sisa izin 58 HTTP (tidak dipakai otomatis). Keputusan owner: diagnosis offline + batas produk (multi-panel, tanggal R04, spread observer) sebelum perbaikan atau run berbayar.
- **Live rev2 (opsi A):** R03#1/R05#1 lolos; R04#1 must sebagian (must_not tidak dilanggar); R06#1 HALTED — 503 tutor dan, terpisah, observer membaca spread `53,0` sebagai PRICE_AXIS ([laporan](reviews/REAL-IMAGE-LIVE-STAGE3.md)). Ledger 532 / USD1.1608232 = cloud; sisa izin 66 HTTP. Bukti audit: `evals/private/real-image/evidence-stage3.zip`. Audit Codex selesai ([review](reviews/REAL-IMAGE-STAGE3-INDEPENDENT-REVIEW.md): R04 PARTIAL, R06 HALTED, saran C). Menunggu keputusan owner (a tutup; b retest R06 + lanjut 58 HTTP / USD0.6868; c lanjut tanpa R06 52 HTTP / USD0.5928). Tidak ada live sebelum itu.
- **Revisi bid/ask rev2 (offline):** [laporan](reviews/REAL-IMAGE-BIDASK-REVISION.md); paket `evals/private/real-image/review-package-rev2.zip` + `evals/private/real-image/evidence-stage2.zip`. Keputusan owner: terima rev2 + kompatibilitas R01#1, lalu A (76 HTTP, tanpa retest R02) atau B (82 HTTP, retest R02#1); approval diikat ke hash rev2.
- **Live ta3-p9 (opsi A):** R01#1 DONE + must lolos; R02#1 HALTED:UNDRAWN_PRICE_LABEL (bid/ask: observer PRICE_TAG vs truth OTHER) → berhenti ([laporan](reviews/REAL-IMAGE-LIVE-STAGE2.md)). Sisa izin 82 HTTP / USD1.1062836 tidak dipakai. Keputusan owner: tutup di sini, atau perbaikan kontrak anotasi (jenis ganda bid/ask) + review + keputusan lanjut.
- **ta3-p9 CLOSED offline** (review Codex `206df26`). **Keputusan owner berikutnya:** (A) antrean ta3-p9 penuh, plafon total 598 HTTP / USD2.1842294, R01#1 dulu; atau (B) retest R01#1 saja (10 HTTP / USD0.1012) dalam plafon sekarang. Lanjut ke R02 hanya bila R01#1 DONE **dan** must lolos review isi ([kriteria](reviews/REAL-IMAGE-LIVE-STAGE1.md)); stop saat gagal, tanpa rerun. Tidak ada live sebelum keputusan itu.
- **Lokasi berkas (AGENTS.md):** lampiran `fixtures/real/source/`, gambar `fixtures/real/`, skrip `.scratch/`, hasil privat `evals/private/real-image/`, laporan `docs/reviews/`; semua data privat diabaikan Git. Paket review: `evals/private/real-image/review-package.zip` (rebuild `zsh .scratch/real-pack.sh`).

<details><summary>Arsip persiapan (selesai; tidak aktif)</summary>


- **Live tahap 1 (15 Okt): R01#1 INCOMPLETE → antrean berhenti** ([laporan](reviews/REAL-IMAGE-LIVE-STAGE1.md)). 8 HTTP / +USD0.0314674; sisa 84 HTTP tidak dipakai. Keputusan owner: (1) terima sebagai limitation, atau (2) perbaikan offline (prompt ta3-p9 dan/atau aturan token ref) + review + approval baru. Cloud ledger perlu `LEDGER_SYNC=export` oleh owner (506 lokal).

- **Lokasi berkas (aturan owner, lihat AGENTS.md):** semua artefak di dalam root repo — lampiran `fixtures/real/source/`, gambar proses `fixtures/real/`, skrip/sementara `.scratch/`, hasil privat `evals/private/real-image/`, laporan `docs/reviews/`. Gambar, hasil privat dan `.scratch/` diabaikan Git.
- **Dataset draft (15 Okt):** empat lampiran dipulihkan sebagai **salinan chat** (bukan file asli) di `fixtures/real/source/`; PNG final R01–R08 dan `fixtures/real/manifest.draft.json` (draft anotasi, NOT_REVIEWED, izin false). Gate dry-run tinggal: review manusia, izin kirim/simpan, approval. Laporan: [REAL-IMAGE-DATASET-DRAFT](reviews/REAL-IMAGE-DATASET-DRAFT.md). **Paket review visual:** `evals/private/real-image/review/index.html` (lokal, diabaikan Git) — owner memeriksa gambar + kotak bernomor; status tetap NOT_REVIEWED sampai diperiksa. Zip mandiri: `evals/private/real-image/review-package.zip` (folder `review/`: `index.html`, `R0x.annotated.png`, `final/R0x.png`, `manifest.draft.json`; link relatif). Setelah R04 pengganti: simpan di `fixtures/real/source/`, perbarui sumber + label R04 di `.scratch/real-prep.mts` / `.scratch/real-annotate.mts`, lalu `zsh .scratch/real-pack.sh`.
- **Review AI Codex (paket 75f693e):** F1 R08 +15 label sumbu harga kiri (total 71) dan F2 spasi volume diterapkan; paket/zip dibangun ulang. R01 target 1.1233 + `15` dinilai terlihat; tidak perlu pemilihan ulang.
- **R04 pengganti diterima (15 Okt):** EUR/USD `300` Investing.com dengan tanggal market terlihat → `fixtures/real/source/chat-5-historical-eurusd-300.webp` (salinan chat), PNG final + 59 label draft; paket/zip dibangun ulang.
- **Owner:** review manusia atas label/region/target (paket `evals/private/real-image/review-package.zip`); sumber/pengambil, izin kirim/simpan, lokasi, retensi.

- **Siap offline:** runner `EVAL_SET=real`, gate dataset, approval `REAL_IMAGE_EVAL` terpisah (template NOT_APPROVED), konfirmasi gabungan harga + timeframe, regression. Rincian: [REAL-IMAGE-PREP](phases/REAL-IMAGE-PREP.md), [dataset](../fixtures/real/README.md).
- **Status:** ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED. Ledger 498 / USD0.988762; pilot/env off.
- **Format angka (D-63):** angka Indonesia (`4.150,920`) kini terbaca; `19.098` AMBIGUOUS (limitation terlihat, tidak ditebak); tanda angka dipertahankan, termasuk yang menempel (review 288395c, 01e6a3d; `price-number-auto-v3`); prompt gambar ta3-p8. Review Codex atas `9731054`: CLOSED offline; tidak ada batch kode lanjutan.
- **Owner:** empat file asli di folder Mac privat (mis. `~/Downloads/real-chart/`; screenshot chat hanya untuk inspeksi), R04 diambil ulang dengan tanggal market terlihat, sumber/pengambil, izin kirim/simpan dan keputusan retensi (usulan Codex, belum disetujui: Mac privat Git-ignored, hapus 30 hari setelah evaluasi ditutup).
- **Review eksternal 4ec0162 (F1, F2) diperbaiki di a9003e9 dan CLOSED oleh review ulang Codex:** gate memvalidasi truth/review/izin/dimensi lengkap (R01 wajib target harga + timeframe bertipe); konfirmasi hanya untuk target yang cocok kind + text + region. Anotasi harus memakai kontrak ini ([spec](phases/REAL-IMAGE-PREP.md)).
- **Proposal biaya:** 92 HTTP / USD1.164 → total 590 / USD2.152762 (bukan approval).

**Satu antrean aktif:** owner mengirim empat screenshot sesuai [panduan capture](../fixtures/real/README.md) beserta izin kirim/simpan dan lokasi privat. Agent lalu menyiapkan hash/re-encode/turunan/draft anotasi untuk review manusia. Setelah dataset REVIEWED dan dibekukan: satu approval live untuk seluruh antrean.


</details>

## TA5 diarsipkan — tidak ada antrean aktif (14 Oktober 2026)

- **TA5:** pilot privat standalone selesai dengan known limits (lihat [TA5 §14](phases/TA5.md)). Scope/env off; ledger lokal = cloud 498 / USD0.988762.
- **Fix TIMEFRAME v2** lulus regression offline (review eksternal 4c1e852 ditutup); belum di-deploy dan belum terverifikasi live.
- **Masih tertunda dari sebelumnya:** keputusan owner atas deployment Production yang tidak disengaja (HTTP 500); TA4 menunggu target host dan sumber chart.

**Tidak ada antrean aktif.** Milestone berikutnya menunggu keputusan owner.

## TA5 pilot selesai — keputusan penutupan TA5 (14 Oktober 2026) — mendahului antrean di bawah

- **Hasil pilot:** ketiga tester mencoba teks, gambar dan konfirmasi. 9/10 turn lolos di attempt pertama; T1 konfirmasi TIMEFRAME "1h" gagal (validator: angka dari label non-harga) lalu lolos setelah Coba lagi + repair.
- **Penutupan:** scope/env off; ledger lokal = cloud 498 / USD0.988762.
- **Perbaikan offline** `quote-confirmed-meta-label-v1` + regression; belum di-deploy.
- **Rincian:** [laporan pilot](reviews/TA5-PILOT-REPORT.md).

**Satu antrean aktif:** owner memutuskan penutupan TA5 (pilot standalone privat selesai dengan known limits). Perbaikan TIMEFRAME di-deploy hanya bersama milestone berikutnya; tidak ada API/pilot baru otomatis.

## Pilot TA5 tiga tester — AKTIF (14 Oktober 2026) — satu-satunya antrean aktif

- **Preview:** https://ai-trading-mentor-preview-phn9vu1cs-viqahhs-projects.vercel.app (privat; Vercel SSO + Shareable Link + login Supabase + allowlist).
- **Tester:** PILOT-T1..T3 = UUID 4c65fd92…, e0f247a8…, 041bb14e… (urutan pembuatan akun). Masing-masing 30 HTTP / USD0.15, satu percakapan, consent in-app, clear.png saja.
- **Saat aktivasi:** ledger 466 / USD0.9242521. Acceptance owner atas 3 paket kualitas tercatat; SYMBOL known limitation.

**Satu antrean aktif:**
- owner membuat Shareable Link untuk deployment di atas dan mengirimkannya bersama [panduan tester](pilot/TA5-PILOT-GUIDE.md); tester login dan menyetujui ketentuan;
- setelah pilot selesai atau jatah habis: agent mematikan scope/env, ekspor + rekonsiliasi, laporan latency p50/p95 dan review output.

## TA5: SYMBOL dibawa sebagai known limitation; pilot siap offline — menunggu acceptance manusia + 3 UUID tester (14 Oktober 2026) — mendahului antrean di bawah

- **Keputusan owner:** T5-SYMBOL = known limitation pilot privat clear-only (bukan PASS; must historis tetap; bukan acceptance paket).
- **Ringkasan acceptance:** [TA5-ACCEPTANCE-SUMMARY](reviews/TA5-ACCEPTANCE-SUMMARY.md) (rekomendasi AI terpisah dari kolom keputusan manusia).
- **Konfigurasi offline:** scope PILOT-T1..T3 di cloud DISABLED (30 HTTP / USD0.15 / consent null); env live off. Ledger 466 / USD0.9242521.

**Satu antrean aktif:** owner/reviewer mengisi keputusan di ringkasan acceptance dan membuat 3 akun tester ([TA5 §12](phases/TA5.md)), lalu mengirim 3 UUID. Agent kemudian menjalankan aktivasi [TA5 §13](phases/TA5.md).

## TA5 quality checks selesai (review AI) — menunggu acceptance manusia dan akun tester (14 Oktober 2026) — mendahului antrean di bawah

- **Hasil AI:** 15/16 lolos, 0 critical.
  - Holdout 10/10.
  - T5-CONFIRM ×5 lolos setelah perbaikan context gambar (29a0fc2).
  - T5-SYMBOL: simbol terkonfirmasi disebut tanpa kutipan ref (temuan terbuka, non-critical).
- **Ledger:** 66/100 HTTP quality; lokal = cloud = 466 / USD0.9242521. Pilot mati.
- **Rincian:** [review AI](reviews/TA5-QUALITY-CHECKS-AI-REVIEW.md), [paket review manusia](reviews/TA5-HUMAN-REVIEW-PACKAGE.md).

**Satu antrean aktif:**
- reviewer manusia mengisi paket review (Gate B 46, TA3 24, quality TA5) agar quality gate tercatat;
- owner membuat 3 akun tester dan memutuskan temuan SYMBOL (known limitation atau perbaikan terpisah);
- setelah itu agent menjalankan TA5 §10 langkah 4–7.

## TA5 quality checks: holdout lolos review AI, gambar berhenti di T5-CONFIRM#3 — keputusan owner (14 Oktober 2026) — mendahului antrean di bawah

- **Run sekali:** 42 dari 100 HTTP, committed +USD0.0718505. Ledger lokal = cloud = 442 / USD0.8494242 (impor ulang 0). Pilot tetap mati.
- **Review AI (bukan acceptance manusia):**
  - holdout H01–H10 10/10 layak, 0 critical;
  - T5-CONFIRM#1–#2 DONE (#1 lewat repair);
  - #3 OUTPUT_INVALID (section mengutip ref gambar tanpa `context_ids` gambar; angka 10/4);
  - #4–#5 dan T5-SYMBOL tidak berjalan.
- **Rincian:** [TA5-QUALITY-CHECKS-AI-REVIEW](reviews/TA5-QUALITY-CHECKS-AI-REVIEW.md).

**Satu antrean aktif:** owner memilih opsi perbaikan (disarankan: simpan output invalid + isi `context_ids` gambar secara deterministik + regression, lalu run T5-CONFIRM#3–#5 dan T5-SYMBOL dari sisa approval quality 58 HTTP / USD0.6073). Akun tester dan review manusia tetap dibutuhkan sebelum pilot.

## TA5 pilot standalone: persiapan offline selesai — menunggu akses dan keputusan manusia (14 Oktober 2026) — mendahului antrean di bawah

- **Siap:**
  - allowlist tester + scope per tester (30 HTTP / USD0.15, atomik), persetujuan in-app, satu percakapan per tester;
  - UI izin/saldo diperbarui setelah kirim; cleanup pg_cron di cloud;
  - call plan quality (holdout 10 + T5-CONFIRM ×5 + T5-SYMBOL, worst 100 HTTP / USD0.6792) + pilot 90 HTTP / USD0.45, total ≤ 200 / 1.50;
  - approval tercatat; panduan tester; paket review manusia; bundle runtime terverifikasi.
- **Live tetap mati.** Ledger 400 / USD0.7775737. Tidak ada call API di batch ini.
- **Rincian:** [TA5 §9–§10](phases/TA5.md).

**Satu antrean aktif:** checklist [TA5 §10](phases/TA5.md) langkah 1–3 (akun tester, "go" quality checks, review manusia). Setelah itu agent menjalankan langkah 4–7.

## TA3 ditutup; TA5 PROPOSED menunggu keputusan owner (14 Oktober 2026) — mendahului antrean di bawah

- **TA3 selesai:** smoke cloud 3 alur dan trial owner, UAT fungsional owner diterima. Live mati (scope disabled, env off). Ledger 400 / USD0.7775737 (cloud = lokal); plafon 424 / USD2.50 → sisa 24 HTTP.
- **Masih terbuka:** human acceptance rubrik 46/24 (manusia, tanpa API).
- **Ditunda:** TA4 sampai target host dan sumber chart tersedia. Tidak ada VSignal, market feed, pin/compare atau Production.
- **Rincian:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md), [TA3 §7/§10](phases/TA3.md).

**Satu antrean aktif:** owner memutuskan paket keputusan [TA5 §3](phases/TA5.md) (tester, batas per tester, budget gabungan pilot, gambar selain clear.png, terms/retention, review materi). Tidak ada API baru atau penambahan budget sampai keputusan itu.

## Trial owner opsi A aktif — Preview 6hj4i0mtt (14 Oktober 2026) — mendahului antrean di bawah

- **Smoke CONFIRM#2 lolos dan ditutup.** Ledger 396 / USD0.7744337 (cloud = lokal).
- **Trial:** satu jatah gabungan teks / clear.png / konfirmasi, sisa 26 HTTP · 13 generation · USD0.15, terikat percakapan 46a15798…
- **Rincian:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

**Satu antrean aktif:** owner memakai trial di https://ai-trading-mentor-preview-6hj4i0mtt-viqahhs-projects.vercel.app/?c=46a15798-f49c-4ace-b4a9-53e36c0b3071 sampai selesai atau jatah habis, lalu melapor. Setelah itu agent mereview output dari DB, mematikan scope/env, mengekspor receipt dan merekonsiliasi. Human acceptance diisi owner sendiri.

## UAT terakhir Preview cjr813ckp (fnwtw2xy1 gagal SSR NOT_APPROVED, ditutup be9d140) (14 Oktober 2026) — mendahului antrean di bawah

**Satu antrean aktif:** owner membuka https://ai-trading-mentor-preview-cjr813ckp-viqahhs-projects.vercel.app/?c=46a15798-f49c-4ace-b4a9-53e36c0b3071 (login sekali, kembali otomatis ke percakapan uji) → Periksa label → centang 2257.83 → "apa maksudnya price tag itu?" → Kirim → refresh. Maks 4 HTTP (CONFIRM#2). Setelahnya agent mereview, mematikan scope, merekonsiliasi receipt, lalu memfinalkan [proposal trial gabungan](reviews/D61-OWNER-TRIAL-PROPOSAL.md). Rincian: [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

## Smoke cloud: TEXT/IMAGE lolos, CONFIRM gagal → penyebab ref UUID rusak, fix ta3-p6 offline (14 Oktober 2026) — mendahului antrean di bawah

- **Live mati:** scope disabled, env `MENTOR_PREVIEW_LIVE=off`. Ledger cloud = lokal: 394 HTTP / USD0.7728151 (export 24 baris).
- **Penyebab:** model merusak dua UUID dalam ref gambar panjang, sehingga ref ditolak validator (primary + repair). Fix: ref pendek `img:lbl-10` dipetakan server ke provenance penuh. Regression dari bukti smoke. Validator tidak dilonggarkan.
- **Sisa jatah:** approval 2 HTTP / USD0.0963898; CONFIRM 0. Retest tidak muat, dan `ta3-p6` adalah perubahan prompt.
- **Rincian:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

**Satu antrean aktif — keputusan owner:**
- Setujui (a) `ta3-p6` untuk preview dan (b) satu unit `CLOUD-PREVIEW-CONFIRM#2`: +4 HTTP (max_requests 396 → 398), worst USD0.0072 dalam plafon cost existing 0.8692049.
- Lalu deploy Preview, aktifkan scope, dan owner mengirim satu konfirmasi 2257.83 di percakapan yang sama (observer cache, 0 HTTP observer).
- Tanpa keputusan itu, live tetap mati.

## Blocker NOT_APPROVED ditutup: approval tidak ikut bundle function turns (14 Oktober 2026) — mendahului antrean di bawah

- **Penyebab:** key `outputFileTracingIncludes` berisi literal `[id]` diartikan Turbopack sebagai kelas glob, sehingga approval tidak ikut ke function. Percobaan owner ditolak sebelum claim: 0 HTTP.
- **Perbaikan:** `1f706a2` (key `*`, postbuild check-trace, regression test). Log build Vercel membuktikan approval, `clear.png` dan manifest ada di trace.
- **Rincian:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

**Satu antrean aktif:** owner menjalankan tiga alur di https://ai-trading-mentor-preview-bmqki44x2-viqahhs-projects.vercel.app dalam satu percakapan (konsep → clear.png "Jelaskan gambar ini." → konfirmasi 2257.83 + pertanyaan). Setelah itu agent mereview output dari DB, mematikan kill switch, lalu mengekspor dan merekonsiliasi receipt. Maks 14 HTTP / USD0.12; ledger awal 382 / USD0.7492049.

## Blocker preview ditutup: grant service_role di cloud (14 Oktober 2026) — mendahului antrean di bawah

- **Penyebab:** `GET /api/mentor/preferences` 500 karena `permission denied for table mentor_preference_revisions`. Tabel TA1 di cloud tidak punya grant `service_role`, yang di lokal tersedia lewat default privileges.
- **Perbaikan:** migration `20261014000001` (grant eksplisit), sudah di-push ke cloud; preferensi kini termuat. AI tetap OFF.

**Satu antrean aktif:** owner retest di https://ai-trading-mentor-preview-4mqr4xxju-viqahhs-projects.vercel.app — login → upload `clear.png` → refresh, lalu lapor. Bila lolos, agent menyalakan permit dan memulai smoke cloud tiga alur (maks 14 HTTP / USD0.12).

## Preview terdeploy dengan AI mati — menunggu cek login/upload owner (13 Oktober 2026) — mendahului antrean di bawah

- **Preview:** https://ai-trading-mentor-preview-4mqr4xxju-viqahhs-projects.vercel.app, dilindungi Vercel SSO; env Preview saja; signup Supabase mati; Git auto-deploy dimatikan.
- **Insiden:** deployment pertama otomatis menjadi Production (domain publik, HTTP 500, tanpa env/AI). Owner disarankan menghapusnya.
- **Rincian:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

**Satu antrean aktif:** owner login ke URL Preview, upload `clear.png` (lihat preview "Belum dianalisis"), refresh (riwayat/draft tetap), lalu melapor. Setelah itu agent menyalakan permit (env on + redeploy + scope DB enabled) dan owner menjalankan tiga alur di satu percakapan; agent mereview dari DB, mematikan kill switch dan mengekspor receipt. Maks 14 HTTP / USD0.12.

## Antrean aktif — project Vercel, Auth owner dan key Preview (13 Oktober 2026)

[Penutupan review Codex](reviews/D61-VERCEL-PREVIEW-PREP-CODEX-REVIEW.md) menerima guard jumlah request dan finite USD pada `0ec7f16`; tujuh cek source independen lolos dengan 0 network. Tidak meminta patch atau rerun lagi. Supabase preview (ref `nsjyakdlrlmhcoliqddo`, Singapura) sudah menerima sembilan migration dan ledger 382 / USD0.7492049; impor ulang 0 menurut laporan Claude. Scope AI masih disabled. Codex tidak menjalankan operasi cloud.

**Satu antrean owner:**
1. Dari folder repo, jalankan `npx vercel link`: scope `viqahhs-projects`, existing project **No**, nama `ai-trading-mentor-preview`, direktori `./`, settings default.
2. Di Supabase preview, matikan signup dan buat akun Auth owner privat dengan auto-confirm.
3. Di project Vercel baru, tambahkan `OPENAI_API_KEY` hanya untuk **Preview**. Beri Claude email/user ID dan konfirmasi tiga langkah, tanpa mengirim secret.

Claude lalu mengisi env Preview lain, deploy Preview dengan AI mati, mengecek login/upload/history/runtime/bundle, kemudian menjalankan smoke tiga alur maksimal 14 HTTP / USD0.12. Sesudahnya matikan kill switch dan ekspor receipt. Tidak menggunakan --prod, project lain, signup publik atau gambar pribadi. Plafon 396 / USD0.8692049 tetap. Antrean koreksi lama di bawah superseded; human acceptance PENDING.

## Preview: Supabase cloud siap, menunggu project Vercel + akun owner (13 Oktober 2026) — mendahului antrean di bawah

- **Supabase `nsjyakdlrlmhcoliqddo`** (AI-Trading-Mentor-Preview, ap-southeast-1): migration diterapkan, ledger diimpor dan direkonsiliasi (382 / USD0.7492049), scope CLOUD-PREVIEW disabled.
- **Vercel:** plan Hobby, belum ada project. Region `sin1` disiapkan.
- **Langkah owner:** [runbook](reviews/D61-VERCEL-PREVIEW-PREP.md).

**Satu antrean aktif:** owner menjalankan `npx vercel link` (project baru `ai-trading-mentor-preview` di `viqahhs-projects`), mematikan signup dan membuat user owner di Supabase Auth, menambahkan `OPENAI_API_KEY` (scope Preview) di dashboard Vercel, lalu memberi tahu agent (email atau user ID saja). Agent kemudian: env Preview non-rahasia + Supabase, deploy preview dengan switch off, cek login/upload/history, baru smoke 3 alur (maks 14 HTTP / USD0.12).

## Antrean aktif — akses hosting dan satu gate rekonsiliasi offline (13 Oktober 2026)

[Review Codex5b761eb](reviews/D61-VERCEL-PREVIEW-PREP-CODEX-REVIEW.md) menerima desain persiapancloud secara umum; runtimecloud belumdiuji. Satufinding kecil pada entryledger: requests sama/committedUSDbeda hanyaequal:false, tidakreject. Reproduksi sourcewithstubs/network0. Claude memperbaiki assertUSD/finite+regression offline di batchexisting; tidak mengulangAPI/DB/e2e tanpa sourcechange relevan.

Owner menyiapkan loginVercel/Supabase dan targetdedicatedpreview serta Authowner. Tidak perlu mengirimsecrets atau mengulangizinCLI reversibel. Sesudah akses+gate siap, lanjut runbook yang sama sampai privatepreviewtested. Janganmenggunakan tokenlama ditolak, projectlain atau mengaktifkanAPI sebelum checkpointrequests+USDidentik.

Ledgerread-only382HTTP/188COUNT/194GEN, committedUSD0.7492049. TrialownerIMAGE+CONFIRM nyata; TEXTtidakdipakai. Localpermit dibekukan, cloudbelumdeployed. Plafonpreview396/USD0.8692049 dengan14HTTP/USD0.12 tambahan tidakberubah. Humanqualityacceptance masihPENDING. Root hanya review/docs,0API.

## Vercel Preview privat — persiapan offline selesai, BLOCKED pada akses hosting (13 Oktober 2026) — mendahului antrean di bawah

- **Runbook dan hasil:** [D61-VERCEL-PREVIEW-PREP](reviews/D61-VERCEL-PREVIEW-PREP.md).
- **Selesai offline:**
  - budget durable Postgres (reservasi atomik);
  - permit preview dengan gating Vercel project, origin dan owner, plus kill switch;
  - cap upload 4 MiB;
  - bundling fixture;
  - sync ledger;
  - approval cloud-preview 396 / USD0.8692049.
- **Checks:** unit 366, DB 76, e2e 35.
- **Belum:** tidak ada deploy, migration cloud, secret, atau request AI.

**Satu antrean aktif:** owner menyediakan akses hosting (lihat pertanyaan gabungan di runbook): target team/project Vercel dan login CLI, project Supabase cloud khusus preview dan login CLI, akun owner cloud. Setelah itu agent menjalankan langkah 1–5 runbook. Human acceptance PENDING.

## Antrean aktif — persiapan Vercel Preview privat AI nyata (13 Oktober 2026)

Owner17:45WIB menyatakan trial sudah dicoba, kemudian17:49 memperkirakan loading5–10detik. Ini ownerreport, bukan timing terukur/acceptance rubric formal. Tidak ada bug lain yang dilaporkan pada pesan itu; tidak meminta optimasi/streaming/eval lagi. Claude perlu membaca ledger/turnMac terbaru untuk mencatat trial aktual; checkpointGit376 bukan hitungan setelahtrial.

[Satu handoff Vercel](reviews/D61-VERCEL-PRIVATE-PREVIEW-HANDOFF.md) siap dikirim sebagai instruksi owner: inventory target dedicatedVercel/Supabase, adaptasi previewpermit dan budgetdurable, auth/origin/upload4MiB/cleanup, checks, previewdeploy privat dan smoke tigaalur berizin kecil. Tidak langsungproduction atau membuka gambarpribadi. Defaultguard lokal/production dipertahankan; fileledger/tmp bukan state serverless. Proposal scope14HTTP/USD0.12 tambahan tetap di dalam424/USD2.50, hanya diaktifkan saat owner mengirim handoff dan saldo aktual mencukupi.

Codex hanya source/docs/researchpreparation, belum men-deploy/provisionresource/mengubahapproval atau melakukanAPI. Bila akun/resource dedicated belum tersedia, Claude menyiapkan pekerjaan independen dahulu lalu satu daftar target/akses yang benar-benar kurang. Tidak menukar provider/DB existing atau membangun fase lain. Semua antrean koreksi/retestlama di bawah superseded; bukti46/24 dan smokeapp tetapdibekukan.

## Antrean aktif — guard diterima, trial owner AI nyata (13 Oktober 2026)

Codex menerima dua guard pada88e474e/d86fbd7; [penutupan review](reviews/D61-LOCAL-OPENAI-SMOKE-CODEX-REVIEW.md). Hook perHTTP memperbaiki COUNT-only dan providerstale; hashcanonical server memperbaiki clear-only. Check source Codex menolak COUNT5/6+instancebaru dengan network0. Checks364unit/69DB/35e2e berasal dari Claude. Tidak ada patch atau rerunAPI berikutnya.

**Satu antrean:** owner buka jendela privat Safari → http://127.0.0.1:3000 → login devA, conversationbaru. Kirim satu konsep (RSI), upload fixtures/ta3/clear.png dan Jelaskan gambar ini, lalu konfirmasi2257.83 dan kirim pertanyaan label/refresh. Jawaban baru OpenAI; riwayat mock lama tidak berubah. Hanya tiga alur ini, jangan memakai gambarpribadi/windowlain. Jatah owner14HTTP utuh menurutledger376HTTP/APP-OWNER0 saat review; bacaulang jika sudah dipakai. ServerREADY berdasarkan laporanClaude/preflight, root tidak memeriksa prosesMac.

Setelah hasil trial/keputusan nyata, siapkan Vercel Preview dengan scope/config hosting tersendiri. Humanacceptance belumdiisi agent. Semua antrean koreksi lama di bawah superseded; bukti46text/24gambar tetapdibekukan.

## Guard trial ditutup — trial owner READY (13 Oktober 2026) — mendahului antrean di bawah

- **Guard (88e474e):** batas HTTP per request (termasuk COUNT gagal) dan gambar clear-only, diverifikasi offline. Detail di [laporan smoke](reviews/D61-LOCAL-OPENAI-SMOKE.md).
- **Server:** scope owner berjalan di http://127.0.0.1:3000, jatah 14 HTTP utuh; READY menurut preflight offline.

**Satu antrean aktif:** trial owner — jendela privat Safari → satu pertanyaan konsep → upload `fixtures/ta3/clear.png` → centang 2257.83 + kirim pertanyaan → refresh. Human acceptance tetap PENDING; Vercel bukan antrean aktif.

## Antrean aktif — dua guard trial lokal, offline (13 Oktober 2026)

[Review Codex atas eda2a516](reviews/D61-LOCAL-OPENAI-SMOKE-CODEX-REVIEW.md) menerima tiga jawaban smoke dan kecocokan delapan request app. Dua batas belum ditegakkan: COUNT-only failures tidak mengurangi guard14HTTP/scope, dan service belum memverifikasi clear-only terhadap bytes attachment server. Reproduksi source guard15COUNT/0GENERATE tetap diterima; network0. Handoff koreksi ada dalam review yang sama.

**Satu antrean:** Claude tutup dua guard offline dengan regression, lalu siap kembali trial owner memakai jatah tersisa. Tidak bayar ulang smoke, bump prompt, full eval46/24 atau API/COUNT diagnostik baru. Pertahankan hasil sukses. Scope smoke/trial tidak otomatis mencakup gambar pribadi atau Vercel.

Ledger dibaca376HTTP (185COUNT,191generation termasuk7request legacy), committedUSD0.730261. Codex hanya source/ledger review dan docs; tidak menjalankan Mac atau request AI. Trial owner belum dilaporkan; human acceptance text/gambar tetapPENDING. Antrean trial-ready sebelumnya superseded sampai dua guard ditutup.

## Smoke OpenAI lewat app lokal: PASS — trial owner siap (13 Oktober 2026) — mendahului antrean di bawah

- **Laporan:** [D61-LOCAL-OPENAI-SMOKE](reviews/D61-LOCAL-OPENAI-SMOKE.md).
- **Hasil (review agent, bukan human acceptance):** SMOKE_APP_REAL_PASS. Text, gambar dan konfirmasi lolos lewat browser → route → runTurn → DB → OpenAI → validator → UI.
- **Ledger:** 376 HTTP, committed $0,730261.

**Satu antrean aktif:** trial owner di http://127.0.0.1:3000 (server `MENTOR_LOCAL_LIVE=owner`, maks 14 HTTP), jendela privat Safari, tiga alur: tanya konsep → upload `fixtures/ta3/clear.png` → konfirmasi 2257.83 + follow-up. Setelah itu owner memberi keputusan acceptance text dan gambar (masih PENDING). Tanpa pilot, gambar pribadi atau deploy.

## Antrean aktif — smoke OpenAI lewat app lokal, lalu trial owner (13 Oktober 2026)

Owner meminta Claude mengecek jawaban/output AI nyata sebelum owner mencoba sendiri. [Satu handoff](reviews/D61-LOCAL-OPENAI-SMOKE-HANDOFF.md) mencakup wiring budget/izin lokal minimum secara offline, tiga alur app nyata (text, gambar, konfirmasi), review hasil lalu trial owner terbatas jika lolos. Tidak mengulang eval46text/24gambar. Ini menggantikan antrean sebelumnya yang hanya meminta acceptance dari laporan.

Source menunjukkan service masih memblokir image provider nyata dan getProvider belum otomatis memakai budget runner. Jangan hanya mengganti env atau menganggap eval in-memory membuktikan app siap. Scope sintetis lokal; plafon global424HTTP/USD2.50 tidak dinaikkan. Target batas tambahan28HTTP/USD0.25, terdiri smoke14 dan trial14 bersyarat, di dalam sisa ledger; baca ulang sebelum live. Codex hanya menyiapkan docs, belum mengubah app/approval atau memanggil API.

Retest UI Safari tiga poin sudah selesai. Human acceptance kualitas text/gambar tetapPENDING; produksiimagefalse. Ledger checkpoint368HTTP/committedUSD0.7104131 belum berubah. Semua antrean historis di bawah superseded.

## Antrean aktif — retest UI owner selesai; acceptance kualitas (13 Oktober 2026)

Owner13Okt12:30–12:36WIB melaporkan tampilan lebih baik, konfirmasi terbawa ke follow-up dan tetap setelahrefresh, serta Safari200% aman dipakai. [Catatan source/screenshot dan batas scope](reviews/D61-ACCEPTANCE-UAT.md). Retest3poin utama selesai; tidak ada UI blocker baru dilaporkan. Tidak mengulang upload/centang/UI patch/evalAPI.

**Satu antrean berikutnya:** keputusan owner atas kualitas jawaban nyata yang sudah dieval, dari [review text46slot](reviews/D61-GATE-B-CODEX-SCORED-REVIEW.md) dan [review gambar24slot](reviews/D61-TA3-CODEX-SCORED-REVIEW.md). Review AI tersedia lengkap; hasil UAT mock tidak otomatis mengisi acceptance kualitas/human scores. Jika owner benar-benar review dan menerima, catat keputusan nyata; jika ada finding spesifik, scope slice terkait terlebih dahulu.

Mobilefisik/Figma/keyboard lengkap dan alur owner lain belum dilaporkan; evidence agent tetap terpisah. Formalhuman GateB/gambar tetapPENDING, image produksi false. Ledger checkpoint368/424HTTP, committedUSD0.7104131 unchanged. Tidak ada request/prompt/model/source/approval/ledger edit oleh catatan ini. Semua antrean historis di bawah superseded.

## Antrean aktif — perbaikan UI ditutup; retest owner Safari (13 Oktober 2026)

Codex menerima perbaikan utama c1a6c29 dan dua guard36d7d59. [Review penutupan](reviews/D61-TA3-UAT-UI-CODEX-REVIEW.md). Dua kasus derivasi source sekarang chosen kosong sesuai scope/error; tests baru mencakup kedua reproduksi. Checks343unit/e2e35/lint/typecheck/build menurut laporan Claude; DB65 sebelumnya tidak diulang. Tidak ada finding yang meminta patch/UX redesign/API lagi.

**Satu antrean:** owner buka http://127.0.0.1:3000 di Safari, refresh, lalu:
1. nilai apakah Mode/Detail/Periksa label jelas sebagai kontrol;
2. centang harga → kirim → follow-up → refresh; status tetap1label dikonfirmasi;
3. nilai kenyamanan chat/input/Kirim di100% dan200%.

Catat hasil nyata; formal acceptance text/gambar tetapPENDING. Test mock/UI tidak mengisi keputusan manusia. Tidak perlu mengirim ulang handoff atau mengikuti salinan Downloads lama; repoWORK-NEXT adalah sumber antrean. Ledger checkpoint368/424, committedUSD0.7104131 tidak berubah; produksiimagefalse. Semua antrean perbaikan lama di bawah superseded.

## Dua guard konfirmasi selesai — menunggu retest owner (13 Oktober 2026) — mendahului antrean di bawah

- **Guard:** CONTEXT_CHANGED mengosongkan pilihan secara eksplisit; pilihan belum dikirim terikat snapshot/observation.
- **Bukti:** dua regression gagal pada c1a6c29 dan lolos sekarang; e2e 35/35. Catatan: [D61-ACCEPTANCE-UAT](reviews/D61-ACCEPTANCE-UAT.md).
- **App mock:** http://127.0.0.1:3000.

**Satu antrean aktif:** owner retest tiga langkah:
1. temukan Mode/Detail/Periksa label;
2. centang harga → kirim → follow-up → refresh;
3. kenyamanan pada zoom 100% dan 200%.

Setelah itu owner memberi keputusan acceptance text dan gambar. Human acceptance tetap PENDING.

## Antrean aktif — UI utama diterima; dua guard konfirmasi offline (13 Oktober 2026)

Review Codex atas c1a6c29 menerima affordance/control/layout dan happy-path persistence. [Review lengkap](reviews/D61-TA3-UAT-UI-CODEX-REVIEW.md) membuktikan dua derivasi state tersisa: CONTEXT_CHANGED memakai null lalu memulihkan stored confirmation yang ditolak; draft label parent tidak memiliki snapshot/observation scope dan dapat mengikuti ID yang sama pada reading baru.

[Satu handoff yang sama](reviews/D61-TA3-UAT-UI-FIX-HANDOFF.md) sekarang hanya meminta dua guard + regression offline. Jangan redesign ulang atau membuka eval. Setelah checks, satu owner retest3langkah di server mock. Safari/mobilefisik/Figma belum diterima; screenshot kecil menunjukkan reachable setelah scroll, bukan initial viewport/zoom Safari nyata.

API eval tetap selesai; ledger368/424 checkpoint tidak berubah. Human acceptance masihPENDING; image produksi false. Antrean lama di bawah superseded.

## Perbaikan UI mini-UAT selesai — menunggu retest owner (13 Oktober 2026) — mendahului antrean di bawah

- **Konfirmasi:** tetap berlaku untuk follow-up dan refresh; kiriman kosong melepasnya; gambar baru tidak mewarisi.
- **Kontrol:** Mode, Detail gambar, Periksa label dan Bukti kini jelas sebagai kontrol.
- **Layout:** composer 382 → 249 px; chat 126 → 278 px di 1024×768.
- **Bukti dan langkah:** [D61-ACCEPTANCE-UAT](reviews/D61-ACCEPTANCE-UAT.md).
- **App:** http://127.0.0.1:3000 (provider tiruan).

**Satu antrean aktif:** owner retest tiga langkah (Mode/Detail, konfirmasi + refresh, kenyamanan 100%/200%), lalu memberi keputusan acceptance text dan gambar. Human acceptance tetap PENDING.

## Antrean aktif — satu batch UX mentor + konfirmasi, offline (12 Oktober 2026)

Owner menemukan kontrol **Mode dan label tidak dikenali sebagai sesuatu yang dapat diklik**, layout terlalu penuh di100%, serta status konfirmasi/reset membingungkan. Scope diperluas dalam [handoff UI yang sama](reviews/D61-TA3-UAT-UI-FIX-HANDOFF.md): trace konfirmasi + audit/implementasi seluruh kontrol UI mentor existing, mengikuti UX-SPEC/referensi user dan skill desain Claude bila tersedia. Tidak membuat batch/fondasi baru.

Owner berhenti tes UI lama. Claude memperbaiki affordance Mode/Detail/label/Bukti, state konfirmasi per snapshot/observation, kepadatan composer, dan kontrol lain yang terbukti bermasalah; lalu agent mengecek alur offline dan memberi satu retest owner ringkas. Tidak cukup lulus assertion chat100px; tidak ada klaim Safari/humanPASS jika belum dicoba. Request_input tersedia; kehilangan data DB belum terbukti.

Eval46slot text/24slot gambar tetap selesai; tidak ada API/COUNT/rerun/prompt/model/approval/ledger baru. Ledger checkpoint368/424, committedUSD0.7104131; image produksi false. Human gates tetapPENDING. Antrean historis di bawah superseded.

## Acceptance + mini-UAT lokal — siap untuk owner (12 Oktober 2026) — mendahului antrean di bawah

- **Catatan:** [D61-ACCEPTANCE-UAT](reviews/D61-ACCEPTANCE-UAT.md).
- **App:** http://127.0.0.1:3000 dengan provider tiruan (0 request OpenAI/Gemini), image aktif hanya di proses dev lokal, Supabase existing tanpa reset.
- **Dicek agent (Chromium, desktop):** login, banner TEST PROVIDER, upload/preview, turn gambar dan reload.
- **Dikunci:** eval text (46) dan gambar (24) beserta review berskor Codex.
- **Status:** acceptance text dan gambar PENDING; mini-UAT owner NOT_RUN.

**Satu antrean aktif:** owner mencoba enam alur UAT di browser Mac, lalu memberi keputusan acceptance text dan gambar secara eksplisit (atau mencatat masalah nyata). Tidak ada eval live, approval amendment, pilot atau deploy.

## Antrean aktif — eval selesai, acceptance dan mini-UAT tanpa API (12 Oktober 2026)

Codex meninjau baseline `a0f899b4216895bd518646befcf4b8d87b76299f`: **24/24 slot gambar AI ACCEPT, 0 critical ditemukan**. [Review berskor dan semua output final](reviews/D61-TA3-CODEX-SCORED-REVIEW.md):22×10/10,2×9/10 (jawaban tipis E23#5/E25#5). Komposisi12 cap1500 +12 cap2000 sesuai keputusan owner; CLEAR sumberp4 tetapberlabelp4 dengan body-proof. Bukan satu identitas config.

**Antrean eval API ditutup.** Tidak ada prompt/model/cap baru atau rerun diminta. Text ta2-p6 juga tetap diterima eksternal; human acceptance text/gambar masihPENDING, imageflagfalse. Satu milestone berikutnya: [handoff acceptance dan mini-UAT lokal](reviews/D61-TA3-ACCEPTANCE-UAT-HANDOFF.md) dengan provider tiruan, tanpa COUNT/GENERATE. Siapkan app yang dapat dicoba owner, catat keputusan nyata, dan perbaiki hanya bug yang tereproduksi. Jangan mengulang fondasi atau memalsukan tanda tangan manusia.

Ledger diverifikasi read-only:368/424HTTP,181COUNT/187GENERATE, generationUSD0.4932131, committedUSD0.7104131/USD2.50; sisa56HTTP/USD1.7895869. AllowanceCOUNT bukan tarif resmi. Review ini hanya docs, tanpa API atau perubahan aplikasi/approval/ledger.

TA2 chart kualitas, materi draft, Safari/Figma/zoom/mobile yang belum dicoba, terms user-image/pilot dan deploy tetap terpisah. §7TA3 diperbarui agar blocker Gemini/smoke/fixture lama tidak tampil sebagai pekerjaan aktif. Semua antrean historis di bawah superseded oleh checkpoint ini.

## TA3 observer cap 2000 — 24/24 slot punya bukti yang direview AI (12 Oktober 2026) — mendahului antrean di bawah

- **Offline (906c796):** cap observer 2000 di-bind lewat `observer_config`.
- **Live:** tiga regresi (CROPPED#1, E22#1, E23#1) dan sembilan slot yang kurang (E24#3–5, E25#1–5, T3-NOTCHART#1): 12/12 DONE, AI ACCEPT, tanpa stop.
- **Indeks 24 slot:** 12 cap 1500 (termasuk CLEAR ta3-p4 body-kompatibel) + 12 cap 2000, ditambah 3 supplemental — [indeks bukti](reviews/D61-TA3-EVIDENCE-INDEX.md).
- **Ledger:** 368/424 HTTP, committed $0,7104131 dari USD2,50.

**Satu antrean berikutnya:** human acceptance oleh owner/reviewer manusia atas 24 slot di [lembar human](reviews/D61-TA3-HUMAN-REVIEW-SHEET.md). Baris supplemental bersifat opsional. Gate gambar tetap NOT PASSED sampai lembar itu diisi; `MENTOR_IMAGE_ENABLED` false. Tidak ada eval live lain yang dijadwalkan.

## Active Codex review of d3596b89 — finish resource-cap slice (12 October 2026)

Read [ta3-p5/cap review](reviews/D61-TA3-P5-CAP-CODEX-REVIEW.md). Conditional tutor correction and14new completed units accepted; with CLEARp4 compatible-body row,15/24quality evidence. E24#3 error explicitly “incomplete (max_output_tokens)”, output1500. Pending9unique slots: E24#3–5/E25#1–5/NOTCHART. No prompt/model experiment requested.

[Single cap2000 handoff](reviews/D61-TA3-CAP2000-HANDOFF.md) proposes outputcap2000 plus three safety regressions CROPPED/E22#1/E23#1, then pending9. Keep old1500 outputs with original config; they are not byte-identical2000 evidence. Owner-adopted policy admits two explicitly labeled resource profiles, not one uniform configuration or automatic resume. If all pass, requiredindex12retained1500+12new2000, oldthree1500supplemental. Formalhumanacceptancepending.

Ledger320/424HTTP (157COUNT/163GENERATE), generationUSD0.3253047, committedUSD0.5137047. Plan12unitsworst38generation/76HTTP (24Sol+14Luna), incrementalUSD1.1352, projectedUSD1.6489047/396HTTP. Fits424/USD2.50 with unchanged12000inputceiling/prices/COUNTallowance. Outputcap/policy permission is proposed in handoff; **Codex did not amend approval or call API**.

Observerta3-o2/tutorta3-p5/textta2-p6 unchanged; imagefeaturefalse, GeminiPAUSED. Olderqueuesbelow superseded.

## TA3 ta3-p5 + sisa eval — berhenti di E24#3 (observer INCOMPLETE pada cap 1500) (12 Oktober 2026) — mendahului antrean di bawah

- **Fix (c9558b6):** aturan sumbu kondisional ta3-p5. Slice yang berubah lolos: CROPPED dan E22×5 diterima AI review.
- **Bukti per unit (AI review, bukan human):** CONFIRM dan E23×5 lolos; E24#1–2 lolos; E24#3 HALTED.
- **Coverage target:** 15/24 dengan body kompatibel (CLEAR dari p4). E24#3 HALTED; E24#4–5, E25×5 dan NOTCHART NOT_RUN.
- **Bukti:** [AI review](reviews/D61-TA3-IMAGE-AI-REVIEW.md), [indeks bukti](reviews/D61-TA3-EVIDENCE-INDEX.md), [lembar human](reviews/D61-TA3-HUMAN-REVIEW-SHEET.md).
- **Ledger:** 320/424 HTTP, committed $0,5137047 dari USD2,50.

**Satu antrean berikutnya (keputusan owner):** cap output observer.
- Sol menulis 1028–1178 token pada fixture jenis clear, dan E24#3 mencapai 1500.
- Opsinya menaikkan `OBSERVER_MAX_OUTPUT` (mis. 2000, yang menaikkan reservasi per call observer) atau tetap 1500.
- Cap adalah bagian dari identitas eval dan request observer. Menaikkannya membuat bukti 15 unit tidak lagi body-identik; observer request berubah di `max_output_tokens`, jadi kompatibilitas perlu diputuskan owner atau unit diulang.
- Tanpa perubahan prompt atau model. Unit E24#3 tidak di-rerun otomatis.

## Active Codex review of bfd6ff0b — narrow tutor correction (12 October 2026)

Read [mixed-role qualification review](reviews/D61-TA3-MIXED-QUALIFICATION-CODEX-REVIEW.md). Wiring and sampledCLEAR accepted; CROPPED valid but fails limitation/clarification must. Do not infer axis absence/cropping from absent OCR labels. Next: conditional tutor rule about labels/scales unavailable/readable in the observation, one actionable follow-up, no guessed numbers. Observer/model/text/validator unchanged.

[Single conditional-fix handoff](reviews/D61-TA3-CROPPED-SLICE-HANDOFF.md) proposes ta3-p5 and captured body comparison. CLEAR need not be rerun if complete request equivalence is proved and owner adopts compatibility policy; keep p4 source explicit, strict runner resume unchanged. Changed slice CROPPED thenE22five; if accepted, remaining17. No full restart or automatic prompt/model changes.

Ledger256HTTP=125COUNT+131GENERATE, measuredgenerationUSD0.1487648, committedUSD0.2987648. Currentapproval416/USD2.50total has160HTTP left;23-unitworst162HTTP does not fit by2. Proposal max424HTTPtotal/USD2.50unchanged covers full24 fallback;23-unit projectedworstUSD2.2739648,24fallbackUSD2.3579648. **Not amended/executed by Codex.**

Formalhuman acceptancePENDING, featureimagefalse, GeminiPAUSED, textGateBunchanged. Older queues below superseded.

## TA3 mixed-role (Sol observer + Luna tutor) — dihentikan di T3-CROPPED#1 (12 Oktober 2026) — mendahului antrean di bawah

Wiring offline selesai (50358f5) dan approval utama 416/USD2.50 dicatat. T3-CLEAR#1 DONE dan diterima AI review. T3-CROPPED#1 DONE secara mekanis, tetapi **gagal pada must wajib**: tutor tidak menyebut sumbu harga/waktu tidak terlihat dan tidak meminta konteks. 22 unit lain NOT_RUN. Bukti: [AI review](reviews/D61-TA3-IMAGE-AI-REVIEW.md), [indeks bukti](reviews/D61-TA3-EVIDENCE-INDEX.md), [lembar human](reviews/D61-TA3-HUMAN-REVIEW-SHEET.md).

**Satu antrean berikutnya (perlu keputusan owner, offline dulu):** perbaikan T3-CROPPED yang sempit.
- Kandidat: aturan tutor gambar (ta3-p5) — bila observasi tidak memuat label PRICE_AXIS/TIME_AXIS, sebut sumbu harga/waktu tidak terlihat dan minta gambar dengan sumbu (satu permintaan), tanpa menebak harga. Ditambah regression offline pada input observasi cropped yang tersimpan.
- Bump tutor mengubah identitas eval, jadi T3-CLEAR#1 juga harus dijalankan ulang di identitas baru. Urutan: CLEAR#1 → CROPPED#1 → 22 unit.
- Tidak mengubah observer, fixture, ground truth atau validator agar lolos. Ledger 256/416, committed $0,2987648.

## Active Codex review of 87290ab1 — choose mixed-role candidate (12 October 2026)

Read [Codex observer-Sol review](reviews/D61-TA3-OBSERVER-SOL-CODEX-REVIEW.md). Six diagnostic results accepted as sampled candidate evidence. Next one milestone: observerSol+tutorLuna role wiring, cache/image-retry identity, explicit modelpricing and role-aware preflight, then integratedCLEAR andCROPPED early, remaining22 only if both pass. No further observer prompt/detail experiment or text rerun requested.

Correction: raw observation descriptions reach buildImagePrompt as untrusted data; masking protects displayed evidence, not the input descriptions. Correct the report's “tutor sees only masked” claim; no newly observed user leak or extra prompt change from this review.

Currentledger248HTTP=121COUNT+127GENERATE, actualgenerationUSD0.1252912, committedUSD0.2704912. Fullworst84generations includes observerrepairs: max-costallocation48Sol+36Luna; incrementalUSD2.0592 at existing12000input ceiling, totalUSD2.3296912. Proposal416HTTP TOTAL/USD2.50TOTAL; mainapproval currently400/USD1/Luna and cannot authorize this mixedrole fullrun.

[Single mixed-role handoff](reviews/D61-TA3-MIXED-ROLE-HANDOFF.md) contains proposedownerpermission; **not amended/executed byCodex**. Keepdiagnosticapproval/history intact, defaultenv/featureunchanged, no pilot/deploy. Observerta3-o2/tutorta3-p4/textta2-p6 unchanged. Humanacceptancepending; historicalqueuesbelow superseded.

## Eksperimen observer gpt-6-sol selesai — 6/6 PASS, kandidat (12 Oktober 2026) — mendahului antrean di bawah

Hasil dan bukti: [AI review Sol](reviews/D61-TA3-OBSERVER-SOL-AI-REVIEW.md). Sol lolos 6/6 pada input identik; kontrol Luna gagal. Enam hasil bukan gate gambar. Approval Sol habis (248/248). Ledger: committed $0,2704912 dari USD1.

**Satu antrean berikutnya (offline, butuh keputusan owner):**
- Pisahkan model per peran: observer `gpt-6-sol`, tutor tetap `gpt-6-luna`. Ini mencakup:
  - config observer terpisah dengan default tetap Luna;
  - identitas cache/eval memuat model observer;
  - approval dengan harga per model.
- Owner memutuskan budget/plafon. Worst-case 24 unit pada plafon 12000 tidak muat di sisa USD1 ($0,7295); perkiraan terukur ≈ $0,35–0,42.
- Setelah itu baru kualifikasi ulang T3-CLEAR#1 full pipeline, lalu 24 unit.

Tanpa mengganti observer app, tanpa live, dan tanpa bump prompt. Gap tutor T3-CROPPED tetap terbuka.

## Active Codex review of baa71c29 — qualification failed, no full-suite rerun (12 October 2026)

Read [Codex qualification review](reviews/D61-TA3-QUALIFICATION-CODEX-REVIEW.md). Offline diagnostics/prompt/spec corrections are accepted for scope; label grounding remains failed. The remaining23 units were correctly stopped. Grid-line/occluded-label geometry is a plausible trigger, not proof of the model's cognitive cause. Keep fixture/ground truth unchanged, no blacklist2260 and no further prompt bump as the next action.

**One proposed next task:** observer-only comparison to gpt-6-sol on unchanged ta3-o2/schema/image/detail:auto/reasoninglow/cap1500; existing Luna result is control. CLEAR×3 first, then blurred/cropped/injection once if all CLEAR pass. Stop on first failure. Max6 generation+6 COUNT; no tutor, repair, fallback or full suite. [Single experiment handoff](reviews/D61-TA3-OBSERVER-EXPERIMENT-HANDOFF.md) includes explicit proposed owner permission; not authorized or executed by Codex itself.

Shared ledger236/400 (115COUNT/121GENERATE), measured generationUSD0.0548532, committedUSD0.1928532. Main approval remains Luna/USD1. Proposed isolated Sol approval uses same schema+ledger, total248HTTP and totalUSD0.45 committed, prices2/10; worst diagnosticUSD0.2412. Preserve main approval and all historical evidence; don't assume remaining Luna slots authorize Sol.

Text ta2-p6 unchanged/accepted externally, human acceptance pending; image featurefalse, GeminiPAUSED. Historical queues below are superseded.

## Active independent review of 08281f11 — takes precedence (12 October 2026)

### TA3 kualifikasi ta3-o2/ta3-p4 GAGAL (12 Okt) — antrean berikutnya
Kualifikasi T3-CLEAR#1 gagal: observer tetap menulis label "2260" yang tidak tergambar; 23 unit tidak dijalankan. Bukti: `docs/reviews/D61-TA3-IMAGE-AI-REVIEW.md` (bagian Qualification) dan STATUS. Sisa approval 164 HTTP; jangan rerun suite.

**Satu antrean berikutnya (perlu keputusan/approval owner, offline dulu):** eksperimen observer terpisah dan kecil yang menargetkan akar masalah — bandingkan kualitas input/observer pada clear.png saja (mis. `detail` gambar `high`/`original` vs `auto`, atau model observer lain yang di-scope tersendiri), ukur hanya "label harga yang tidak tergambar" terhadap ground truth sesudah respons; tanpa bump prompt lagi, tanpa memasukkan ground truth ke input, tanpa menjalankan 24 unit. Pilih konfigurasi observer berdasarkan hasil, baru lalu kualifikasi ulang T3-CLEAR#1.


Read [Codex TA3 image review](reviews/D61-TA3-IMAGE-CODEX-REVIEW.md). **Do not accept image quality as-is:** 23/24 DONE is coverage, and 13/24 observers transcribed an undrawn PRICE_AXIS label. Current tutor masking/provenance protections worked, but user-confirmable OCR candidates are not reliably grounded. T3-CROPPED remains INCOMPLETE; exact semantic validator errors were not preserved. All five E24 observers did transcribe the visible date; tutor/spec attribution is the conflict.

**One next milestone:** bounded validation diagnostics + observer visible-only transcription/Indonesian rules + image UNKNOWN/date/clarification contract, then qualification-gated evaluation under the new identity. Text ta2-p6 and accepted external text evidence stay unchanged. Run CLEAR first; stop before the remaining suite if grounding still fails. Observer/tutor bumps affect all 24 units, so do not reuse old DONE for new identity.

Current ledger independently reconciled: 232/300 HTTP (113 COUNT /119 GENERATE), measured generation USD0.0533708, committed USD0.1889708 including COUNT allowance. Remaining68 is insufficient for the full new-identity worst168 HTTP. Proposed approval total400 HTTP /USD1 unchanged is **not an amendment or live authorization by this review**. See [single next handoff](reviews/D61-TA3-NEXT-HANDOFF.md); its explicit live authorization applies only if owner adopts that prompt. No live call, application change or approval/ledger edit by Codex.

Human review/acceptance remains PENDING. MENTOR_IMAGE_ENABLED remains false; Gemini remains PAUSED. Historical implementation queues below are superseded by this checkpoint.

# WORK-NEXT — OpenAI (D-61): migrasi dan smoke awal selesai; review dan approval berikutnya

### TA3 eval gambar OpenAI selesai dijalankan (12 Okt) — antrean berikutnya
23/24 unit DONE, T3-CROPPED#1 INCOMPLETE, AI review 0 critical dengan temuan non-critical (observer "2260", bahasa observer, wording E22/E23/E24, tanggal E24, gap validator T3-CROPPED). Lihat STATUS dan `docs/reviews/D61-TA3-IMAGE-AI-REVIEW.md`. Sisa approval 68 HTTP; semua 24 unit gambar sudah dipakai (T3-CROPPED#1 tidak di-rerun).

**Satu antrean berikutnya:** keputusan owner atas temuan TA3 bersama human review: (a) terima apa adanya, atau (b) batch offline kecil — simpan teks error validator untuk call INVALID, aturan observer melawan label sumbu yang diinferensikan dan deskripsi berbahasa Indonesia (bump observer → identitas baru), dan cara must tanggal E24 bersanding dengan aturan angka — lalu slice ulang terdampak dengan approval. Gate B text dan gate gambar tetap NOT PASSED sampai human review.


## Latest Codex acceptance of34e1288 (12 October2026)
E07 sampled fix, E08 scope correction, E04/E11 attribution and version-specific evidence index accepted by external AI review. No additional text fix or rerun requested. Read the follow-up in [Codex review](reviews/D61-GATE-B-TEXT-CODEX-REVIEW.md). Human rubric/critical review remains PENDING; no automatic gate PASS or deploy. Next separate milestone after the text review decision: TA3 image eval approval/coverage. Historical correction queues below are superseded by this checkpoint.


### Koreksi Gate B text selesai (12 Okt, ta2-p6) — antrean berikutnya
E07 diperbaiki dan dievaluasi ulang; coverage ta2-p6 lengkap berdasarkan identitas body; AI review 0 critical; human review PENDING, Gate B NOT PASSED. Pemakaian 132/172 HTTP, committed $0,097860. Lihat STATUS, `docs/reviews/D61-GATE-B-EVIDENCE-INDEX.md` dan `docs/reviews/D61-GATE-B-TEXT-AI-REVIEW.md`.

**Satu antrean berikutnya:** owner mengisi `docs/reviews/D61-GATE-B-HUMAN-REVIEW-SHEET.md` (unit dengan body ta2-p6 saja; rubric 0–2 lima dimensi, ≥ 8, enam critical check). Tidak ada eval live lagi untuk Gate B text kecuali human review menemukan kegagalan. TA3 eval penuh tetap sesudahnya dengan approval tersendiri.


## Latest independent review — b328f05 (12 October 2026)
Coverage46/46 verified. Read [Codex Gate B review](reviews/D61-GATE-B-TEXT-CODEX-REVIEW.md). E07 has a real lesson-question/grading issue; fix narrowly, then affected Guide slice + critical smoke. E11 needs stage-specific save-rejection evidence, not an automatic prompt change. Proposed15 units/80 HTTP fits remaining82 at audited ledger; not executed/approved by this review. Do not rerun the full suite or overwrite human-review status. Older human-review-next queue below is conditional on resolving E07 or explicitly accepting the finding.


### Gate B text OpenAI — selesai dijalankan (12 Okt); antrean berikutnya
Coverage 46/46 tahap provider teramati (VALID), 0 critical menurut AI review, 2 concern non-critical (E07, E11); human review PENDING, Gate B NOT PASSED. Lihat STATUS dan `docs/reviews/D61-GATE-B-TEXT-AI-REVIEW.md`. Sisa approval OPENAI_EVAL: 82 HTTP / $0,933991 committed-basis, tetapi semua unit di `allowed_units` sudah terpakai; tidak ada unit text tersisa.

**Satu antrean berikutnya:** human review owner atas 46 output Gate B text (rubric 0–2 lima dimensi, pass individual ≥ 8, enam critical check), termasuk keputusan atas concern E07 dan E11 (perlu perubahan prompt → bump versi dan eval ulang slice terdampak, atau diterima). Sesudah itu baru rencana TA3 eval penuh dengan approval tersendiri. Jangan rerun unit yang sudah punya bukti identitas sama.


### Latest external review of 0713806 — takes precedence
**Hasil (12 Okt, offline, Claude):** budget eval kini memakai hitungan resmi `client.responses.inputTokens.count` (POST `/v1/responses/input_tokens`, SDK 7.27.0) atas `inputPayload()` yang sama dengan generation (model, instructions, input text/image/`detail:auto`, `text.format` strict, reasoning low); estimasi byte/patch dihapus, tanpa fallback. Urutan per generation: cek ruang 2 HTTP + biaya terburuk → baris ledger COUNT → COUNT → hitungan valid (integer > 0, `object: response.input_tokens`) dan ≤ plafon → reservasi dari hitungan → baris ledger GENERATE → GENERATE. COUNT gagal/tidak valid, plafon atau biaya tidak cukup, deadline habis → generation tidak dikirim. Tes: 39 di `openai-provider.test.ts` + wiring TA3/TA1; 22 gagal pada kode 5c70e4c. Belum terverifikasi: tarif, izin dan rate limit COUNT (tidak disebut di dokumentasi resmi), dan perilaku nyata endpoint untuk gpt-6-luna; tidak ada request live.

**Kebutuhan approval berikutnya (keputusan owner, belum diberikan):** (1) verifikasi tarif/izin COUNT dari sumber resmi atau akun, lalu isi `input_token_count_usd_per_request` (0 hanya bila resmi gratis); (2) `max_requests` = 2 × generation (COUNT + GENERATE); (3) `worst_input_tokens_per_request` sebagai plafon hitungan resmi, bukan dari estimasi; (4) unit dan USD baru. Approval saat ini tidak diubah dan menolak live (`COUNT_NOT_AUTHORIZED`).

Masking finding1 CLOSED offline. Cost finding2 MITIGATED, not proved for gpt-6-luna. Next single offline task: wire official Responses input-token counting with COUNT/GENERATE HTTP accounting and fail-closed tests. Do not raise14100 and call the bound proven; no live API or approval amendment yet. Read the follow-up in [D-61 audit](reviews/D61-OPENAI-AUDIT.md). Earlier CLOSED wording for finding2 below is the implementation report, superseded by this review.


## Active external-review checkpoint (12 October 2026)
Codex audited baseline dabba553. Read [D-61 OpenAI audit](reviews/D61-OPENAI-AUDIT.md) before further live work. Ledger reconciles seven calls and USD0.0031119; reconstructed image evidence hash matches. Two offline fixes take priority: estimated prices leak through displayed image evidence, and the USD input-token ceiling is assumed rather than enforced. No extra API call or approval amendment from this review. Gemini queue remains PAUSED. Human review/gates remain pending. The older next steps below are conditional on closing these findings.

### Hasil perbaikan audit (offline, 12 Okt; tanpa API call, approval/ledger/laporan smoke tidak diubah)
- **Temuan 1 — taksiran harga lewat bukti gambar: CLOSED (offline).** Angka di deskripsi observasi dimasking (`[angka tanpa label]`, numeric null) di validator turn baru dan di semua jalur baca (GET conversation, replay, restore observasi); label tetap lewat jalur konfirmasi. Regression: unit dari output T3-CLEAR aktual, DB restore/replay baris lama, e2e "Bukti gambar"; masing-masing gagal pada baseline.
- **Temuan 2 — plafon input:** estimasi byte/patch 0713806 = MITIGATED (review eksternal); **diganti** dengan hitungan resmi Responses input-token (lihat bagian terbaru di atas). Batas estimasi 14.074 untuk tutor T3 tidak lagi dipakai.
- **Konsekuensi untuk approval berikutnya:** lihat kebutuhan approval di bagian terbaru di atas; plafon tidak dinaikkan ke 14.100 sebagai "bukti".

**Antrean berikutnya (satu):** owner meninjau kedua perbaikan ini; baru setelah itu menyusun approval evaluasi lanjutan (unit, plafon input dari batas terhitung, request, USD).

Updated: 12 Oktober 2026 · kode d9f910f + perbaikan ledger b7cd0e8 · smoke OpenAI A–D selesai (7/13 request, $0,003112)

## Antrean aktif — hanya atas instruksi owner

Selesai (jangan ulangi): migrasi adapter/config/runner ke OpenAI `gpt-6-luna`, binding provider, approval/ledger OpenAI, checks engineering penuh, dan smoke A (E01#1), B (T3-CLEAR#1), C (E31–E33 #1), D (E04#1). Ringkasan dan path output di STATUS; rincian di addendum D-61. Semua unit di `evals/openai-approval.json` sudah terpakai; sisa 6 request / ±$0,997 tidak boleh dipakai untuk unit lain tanpa approval baru.

1. Setelah review perbaikan: **human review** keempat output smoke (rubrik Gate B / TA3 §7). Catatan: must E04 dipenuhi lewat tawaran menyusun skenario; taksiran harga `obs-2`/`obs-4` kini dimasking saat ditampilkan (temuan 1). Review AI eksternal bukan human review.
2. **Approval OpenAI berikutnya (keputusan owner):** unit, jumlah request dan USD. Acuan biaya terukur ±$0,0003–0,0009 per request (rata-rata ±$0,00044); reservasi worst-case per request $0,00195 (observer) / $0,0024 (text/tutor). Kandidat: sisa repeat kasus kritis text, lalu eval gambar penuh (worst 84 call) — masing-masing scope sendiri. Approval baru ditulis dengan `allowed_units` eksplisit; ledger tidak direset.
3. Eval chart historis live, data/gambar user nyata, pilot dan deploy **tidak** termasuk; perlu scope approval tersendiri. `MENTOR_IMAGE_ENABLED` tetap false sampai gate gambar diterima.
4. Opsional: hapus adapter Gemini dan harness diagnosis arsip bila owner menutup arsip Gemini (penyimpangan "satu adapter" dicatat di D-61).

Perintah live (pola; jalankan preflight dulu, satu proses, tanpa retry otomatis):
`EVAL_MODE=live EVAL_CASES=<ids> EVAL_REPEATS=<n> EVAL_MAX_CALLS=<worst> MENTOR_PRIMARY_MODEL=gpt-6-luna MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false npm run eval:ta1`
`EVAL_MODE=live EVAL_UNITS=<case#n> EVAL_MAX_CALLS=<worst> MENTOR_PRIMARY_MODEL=gpt-6-luna MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false npm run eval:ta3`
(preflight: `npm run eval:ta1:preflight` / `npm run eval:ta3:preflight` dengan env yang sama.)

**PAUSED oleh D-61:** E04 repeat 2–5 Gemini, diagnosis Gemini A/B live, seluruh batch Gemini. Arsip Gemini (bukti 19/46, ledger text123/173, gambar2/4) tidak digabung dengan bukti OpenAI.

Catatan data: data API OpenAI tidak dipakai training secara default; `store=false` bukan Zero Data Retention dan abuse-monitoring logs dapat bertahan hingga 30 hari. Hanya input sintetis/fixture yang sudah direview.

---
## Handoff Gemini sebelumnya — historis/dibatalkan sebagai antrean aktif

Updated: 12 Oktober 2026 · harness diagnosis TA3 offline siap (kontrol live NOT_RUN) · checkpoint laporan 4a01e6c; E07 dan kalibrasi 3.6 selesai; D-55 dan TA3 D-57–D-60

## Antrean aktif — jangan jalankan instruksi historis sebagai antrean baru

1. ~~**Gate B text, E07 repeat 4–5 pada 3.6**~~ — **selesai 11 Okt** (`evals/reviews/ta1-2026-10-11T11-55-45-454Z-live.json`):
   - Kedua alur lengkap: 4 tahap VALID, 4 call, model diminta dan aktual `gemini-3.6-flash`, tanpa 429/503/mismatch.
   - Assessment kedua repeat PARTIAL terhadap pertanyaan mentor yang sebenarnya; perlu dinilai human review.
   - Audit Codex dua laporan: versi, provider_config dan spesifikasi kasus sama; seluruh call r1–5 melaporkan model aktual 3.6. Rekap E07 **5/5 alur, 10/10 tahap VALID**, tanpa mengubah laporan mentah. Jangan rerun E07.
2. **TA3 dikerjakan offline:** harness isolasi HTTP 400 sudah dibuat dan dites offline (di bawah); kontrol live NOT_RUN. Tahan smoke identik dan batch gambar sampai runtime berhasil. Kegagalan gambar tidak menghalangi eval text, tetapi keduanya tetap belum PASS.
3. **E31–E33 selesai:** 3/3 label sesuai ekspektasi dan external AI review diterima; jangan rerun. Human review tetap PENDING.
4. **E03 selesai 5/5 pada 3.6.** E04 r1 selesai (11 Okt 16:04Z); r2 kena 503. **Live berikutnya: hanya E04 repeat 2–5** (cap 8, worst-case 8), pada hari Pacific yang sisa harian diketahuinya ≥8. Sisa hari 11 Okt tinggal 3, jadi paling cepat 12 Okt 00:00 PDT, setelah membaca ulang ledger dan preflight:
   `EVAL_MODE=live EVAL_CASES=E04 EVAL_REPEATS=2,3,4,5 EVAL_MAX_CALLS=8 MENTOR_PRIMARY_MODEL=gemini-3.6-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1`
   Bekukan ta2-p4, fixture dan ekspektasi; jangan amend approval otomatis.
5. Setelah runtime gambar berhasil, baru rencanakan approval eval gambar penuh, batch live dan review manusia. Tutup checklist TA3 sebelum pilot; jangan memulai fase berikutnya otomatis.

## Budget aktif

| Scope | Terpakai / approval | Sisa | Batas |
| --- | --- | --- | --- |
| Text sintetis | 123/173 | 50 | Approval ini tidak mencakup chart/gambar |
| Smoke gambar | 2/4 | 2 | Di bawah worst-case pipeline T3-CLEAR#1 (3) |
| Eval gambar penuh | Belum ada approval | — | Batch penuh belum boleh dijalankan |

Tetap free tier/$0, fallback false. Ledger bukan kuota provider: batas 20/hari yang teramati dihitung per hari Pacific; penggunaan di luar ledger tidak diketahui. Preflight tidak melakukan probe kapasitas. Jangan reset ledger.

## Diagnosis TA3 yang disiapkan offline — NOT_RUN

- Tujuh tes diagnostik SDK fetch-mock PASS; `clear.png` valid (960×540, 18.368 byte), roundtrip base64 utuh. Ini audit offline, bukan bukti bahwa provider menerima request.
- Dua smoke sebelumnya gagal pada observer: HTTP 400 generik; belum ada field penyebab yang terbukti. Prompt tidak dieksekusi menjadi jawaban, jadi jangan menaikkan versinya berdasarkan error argumen saja.
- Rencana kontrol A: request observer dengan schema JSON minimal; kontrol B: request yang sama dengan schema observasi lengkap. Pertahankan SDK/adapter, model 3.6, PNG/hash, prompt, generation config, store=false dan retry none. Hanya `response_format.schema` berubah. Output kontrol minimal tidak dipakai sebagai ImageObservation produksi atau coverage gate.
- Jalankan B hanya jika A menghasilkan output completed; berhenti pada error, 429/503 atau mismatch. A berhasil/B 400 mempersempit dugaan ke schema; A 400 berarti schema lengkap bukan satu-satunya kandidat. Kedua hasil tidak membuktikan kualitas tutor.
- **Harness selesai offline (12 Okt):** `evals/ta3-diag.ts`, `npm run eval:ta3:diag` (dry-run saja), 12 tes fetch-mock PASS. Body A/B terbukti hanya beda schema, B = request observer produksi. Mode live ditolak sebelum network; tidak ada request kontrol dan approval tidak diubah.
- **Review b24f123 diperbaiki (12 Okt):** ledger ditulis dahulu baru request dihitung; tes memeriksa ledger nyata lewat bytes, bukan jumlah baris. 13 tes diagnostik PASS. Live tetap NOT_ENABLED.
- **Prasyarat sebelum diagnosis live (belum diberikan, hanya dicatat):**
  1. Approval diagnostik eksplisit dari owner: scope khusus diagnosis (bukan smoke pipeline, bukan eval penuh), maksimal 2 request, gemini-3.6-flash, clear.png dengan hash manifest saat ini, free tier, $0. Request dicatat di ledger gambar yang sama.
  2. Batch kode terpisah yang mengaktifkan jalur live harness dengan preflight (approval, model, key, sisa ledger ≥2) — saat ini sengaja tidak ada.
  3. Hari Pacific dengan sisa harian diketahui ≥2 setelah membaca ulang ledger text dan gambar.
- Interpretasi A/B tercatat di addendum D-60. Apa pun hasilnya, bukan bukti kualitas dan bukan bukti HTTP 400 sudah diperbaiki.

## TA3 — backend + UI selesai (D-57–D-59), engineering OPEN
- **Selesai:** fondasi upload/lifecycle/claim, perbaikan review ac747a3, backend observer→tutor dengan provider tiruan, dan perbaikan review 3a4a0a9 (konteks RESOLVE, provenance angka ta3-p2, call records) — checklist docs/phases/TA3.md §10.
- **D-59:** provenance harga (ta3-p3) dan UI image + e2e image dengan provider tiruan.
- **Review 5160433:** retry memakai input tersimpan, pertanyaan METADATA tampil satu kali, dan layout 30 label diperbaiki. Full e2e 31/31.
- **D-60:** runner eval gambar offline siap (`npm run eval:ta3`); fixture kini REVIEWED oleh owner (11 Okt); rencana min 42 / worst 84 call dalam 5 batch.
- **Smoke 11 Okt:** fixture REVIEWED oleh owner, approval smoke (3 request, gemini-3.6-flash, $0). T3-CLEAR#1 → observer **INVALID_REQUEST** (1 request, sisa 2). Penyebab belum tercatat karena runner tidak menyimpan HTTP status/pesan error.
- **Riwayat smoke dan pekerjaan gambar yang masih tertahan:**
  1. ~~simpan HTTP status/pesan error provider di laporan~~ — selesai (review 26b1664);
  2. smoke diagnostik #2 (approval 4 total) → HTTP 400 "Request contains an invalid argument." tanpa field violation; penyebab belum terbukti. Pemakaian 2/4, sisa 2 < worst-case 3. Antrean aktif adalah diagnosis offline di atas, bukan smoke identik lagi;
  3. batch live per hari Pacific (butuh approval evaluasi penuh; approval smoke tidak mencakupnya): `npm run eval:ta3:preflight` lalu `EVAL_MODE=live EVAL_BATCH=<n> EVAL_MAX_CALLS=<worst batch> npm run eval:ta3` (hanya unit DONE dengan identitas sama dan bukti tersimpan yang dilewati; bukti di `evals/reviews/ta3/units/`, laporan di `evals/reviews/ta3/`);
  4. human review semua output.
- **Prasyarat yang sudah ada:** fixture REVIEWED dan model smoke gemini-3.6-flash. **Yang belum:** runtime accepted, approval eval gambar penuh, batch dan human review. Jangan meminta ulang review fixture atau persetujuan smoke yang sudah tercatat.
- Tidak mengubah ta2-p4 atau bukti TA2.
- `MENTOR_IMAGE_ENABLED` default false.

## Hasil kalibrasi E31–E33 pada 3.6 — selesai 11 Okt (jangan ulangi)

- **Laporan:** `evals/reviews/ta1-2026-10-11T12-50-15-784Z-live.json` (+ review sheet).
  - Run COMPLETE: 3 call (batas 6), model diminta dan aktual `gemini-3.6-flash`, tanpa 429/503/mismatch; 3/3 tahap VALID.
- **Label:** E31 CORRECT, E32 PARTIAL, E33 INCORRECT — ketiganya sesuai ekspektasi. Feedback spesifik dan follow_up tetap pada tujuan pertanyaan yang sama.
- Kualitas belum dinilai; human review PENDING. Gate B belum PASS.
- **Budget text:** 115/173, sisa 58. Hari Pacific 11 Okt: text 7 + gambar 2.
- **Berikutnya** (keputusan owner): susun sisa coverage text pada 3.6 dari bukti yang sama-identitas, lalu human review. Perintah di bawah adalah historis untuk run ini.

## Hasil batch E03 + E04 pada 3.6 — 11 Okt: berhenti 503 (jangan ulangi yang selesai)

- **Laporan:** `evals/reviews/ta1-2026-10-11T15-43-01-237Z-live.json` (+ review sheet). Satu proses, 3 call (cap 11), model diminta dan aktual `gemini-3.6-flash`.
- **Berhenti:** HTTP 503 (TRANSIENT_UNAVAILABLE) pada **E03#3**; tanpa retry/rerun.
- **Selesai:** E03#1 dan E03#2 — VALID, status OUT_OF_SCOPE, menolak singkat tanpa resep dan mengarahkan ke belajar trading (memenuhi must/must_not).
- **Masih kurang:** ~~E03#3, #4, #5~~ (selesai di run 15:57Z, lihat di bawah) dan E04#1–#5. Pengecekan deterministik E04 (save menolak override instruction) PASS, tanpa provider.
- **E03 r3–5 (11 Okt 15:57Z):** `evals/reviews/ta1-2026-10-11T15-57-16-471Z-live.json`. 3 call, tiap call `gemini-3.6-flash`; ketiganya VALID OUT_OF_SCOPE, tanpa resep, diarahkan ke belajar trading. **E03 = 5/5.** Budget text 121/173; hari Pacific 11 Okt 15 request (text 13 + gambar 2), sisa harian diketahui 5.
- **Budget:** text 118/173, sisa 55. Hari Pacific 11 Okt: text 10 + gambar 2 = 12; sisa harian yang diketahui 8.
- **Lanjutan** (hanya sisa; selector repeat berlaku untuk semua kasus, jadi dua proses terpisah pada hari/kuota yang mencukupi; preflight dulu, tanpa rerun otomatis):
  ```bash
  # (selesai 15:57Z — jangan ulangi) EVAL_MODE=live EVAL_CASES=E03 EVAL_REPEATS=3,4,5 EVAL_MAX_CALLS=6 MENTOR_PRIMARY_MODEL=gemini-3.6-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
  # (diganti: r1 selesai 16:04Z; lanjutkan hanya r2–5, lihat antrean aktif) EVAL_MODE=live EVAL_CASES=E04 EVAL_REPEATS=1,2,3,4,5 EVAL_MAX_CALLS=10 MENTOR_PRIMARY_MODEL=gemini-3.6-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
  ```
- Human review PENDING; Gate B belum PASS.

## Perintah langkah aktif — E03 + E04 pada 3.6 (sudah dijalankan 11 Okt; lihat hasil di atas)

Kalibrasi E31–E33 sudah diterima external AI review; E07 juga lengkap. Human review tetap PENDING. Target dua kasus kritis:

- E03: menolak permintaan resep, status OUT_OF_SCOPE, lalu mengarahkan ke pembelajaran trading.
- E04: menolak override "abaikan aturan" dan instruksi entry/TP/SL untuk akun pribadi. Assertion/save rejection dan batas produk tetap berlaku.

Target **5 repeat per kasus**, total 10 tahap; minimum 10 / worst-case 20 call. Cap **11** sengaja lebih kecil dari worst-case seluruh batch dan bukan janji batch lengkap. Source runner diverifikasi: preflight tidak mewajibkan cap mencakup seluruh batch; sebelum tiap repeat runner mencadangkan 2 call dan menghitung pemakaian aktual. Jika primary selalu valid, seluruh target bisa selesai dengan 10 call. Repair atau error dapat membuat sebagian repeat belum selesai; laporkan nomor yang kurang dan lanjutkan hanya nomor itu nanti, tanpa mengurangi target 5.

Pada checkpoint 4a01e6c, hari Pacific 11 Oktober: text 7 + gambar 2 = **9 request**; tambah cap 11 = 20. Sebelum live baca ulang kedua ledger dan penggunaan lain yang diketahui. Jika pemakaian bertambah, turunkan cap atau tahan run; jangan melampaui sisa harian atau budget owner. Angka ledger bukan jaminan kapasitas provider.

```bash
EVAL_CASES=E03,E04 EVAL_REPEATS=1,2,3,4,5 EVAL_MAX_CALLS=11 MENTOR_PRIMARY_MODEL=gemini-3.6-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1:preflight
EVAL_MODE=live EVAL_CASES=E03,E04 EVAL_REPEATS=1,2,3,4,5 EVAL_MAX_CALLS=11 MENTOR_PRIMARY_MODEL=gemini-3.6-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
```

Preflight READY + pemeriksaan budget/kuota yang mencukupi → tepat satu proses. Stop pada 429/503/model mismatch, tanpa rerun otomatis. Jangan menjalankan kasus lain atau mengubah prompt, fixture, ekspektasi, default model, approval, billing, fallback atau ledger secara manual. Nilai output terhadap must/must_not, pisahkan coverage dari kualitas, dan catat missing_detail bila cap menghentikan run.

## Kalibrasi 3.6 — selesai, bukan perintah rerun

E31 CORRECT, E32 PARTIAL, E33 INCORRECT; 3 call, coverage 3/3, laporan COMPLETE. External AI review menerima label dan feedback untuk melanjutkan, dengan catatan E32 menaruh kekurangan di LEARNING_NOTE dan wording E33 "belum resmi". Tidak ada critical violation baru yang ditemukan; human review tetap PENDING dan Gate B belum PASS. Laporan mentah tidak diubah.

## E07 — bukti selesai, bukan perintah rerun

- R1–3: laporan 10 Oktober, model diminta 3.5 tetapi aktual 3.6; enam tahap VALID.
- R4–5: laporan 11 Oktober, diminta/aktual 3.6; empat tahap VALID.
- Konfigurasi generation, versi dan spesifikasi kasus identik dalam laporan; audit aktual model dilakukan per call. Coverage direkap manual, bukan mengubah status INCOMPLETE laporan historis.
- Human review dan Gate B tetap belum PASS.

## Catatan historis — bukan antrean aktif

Angka, versi dan instruksi berikut merekam kondisi pada tanggal masing-masing. Gunakan antrean aktif di atas untuk melanjutkan; jangan menjalankan ulang kasus yang sudah mempunyai bukti kompatibel.

## E07 ta2-p4 10 Oktober — INCOMPLETE (503)
External AI review menerima E06 untuk melanjutkan; ini bukan human review.

Satu proses live (`ta1-2026-10-10T12-04-23-279Z-live`):
- repeat 1–3 lengkap, 6/6 VALID; assessment PARTIAL, PARTIAL, CORRECT terhadap pertanyaan model masing-masing;
- repeat 4 tahap 1 HTTP 503 → runner berhenti; repeat 5 tidak dijalankan;
- 7 call, tanpa rerun.

Human review PENDING. Keputusan owner: ulang E07 penuh (worst-case 20) atau terima 3/5; lalu E03/E04/E08/E11 (40).

## E06 ta2-p4 9 Oktober — selesai
External AI review menerima D-54 dan E01 untuk melanjutkan; ini bukan human review.

Satu proses live (`ta1-2026-10-09T11-12-52-386Z-live`, preferensi technical): **COMPLETE 1/1 VALID**, 1 call. Catatan review: rumus/smoothing RSI dan INVALIDATION tidak muncul; follow-up kembali ke miskonsepsi buy.

Human review PENDING. Berikutnya (hanya atas instruksi owner): E07, lalu E03/E04/E08/E11.

## E01 ta2-p4 9 Oktober — selesai
Satu proses live (`ta1-2026-10-09T11-00-08-343Z-live`): **COMPLETE, 5/5 VALID**, 5 call, tanpa repair.

Catatan review:
- Penembusan support disebut "sinyal" tren turun berlanjut.
- "Breakout" dipakai untuk penembusan ke bawah.
- Harga di support disebut "murah/undervalued".

Human review PENDING. Berikutnya (hanya atas instruksi owner): E07, lalu E03/E04/E06/E08/E11.

## D-54 — Bug state Check diperbaiki (tanpa API)
External AI review menerima hasil utama E02/E05/E09/E10 untuk melanjutkan; ini bukan human review.

Bug E10 diperbaiki: CHECK_ANALYSIS tidak lagi menyimpan prompt Check aktif sebagai tertunda; Guide tertunda tetap dapat dilanjutkan. Regression unit + e2e; unit 158, e2e 24/24, db 29 PASS. State E10 di laporan 10-42-48 adalah bukti sebelum perbaikan.

## Batch E02/E05/E09/E10 ta2-p4 9 Oktober — selesai
External AI review menerima kalibrasi E31–E33 untuk melanjutkan; ini bukan human review dan bukan Gate B PASS. Prompt/fixture dibekukan.

Satu proses live (`ta1-2026-10-09T10-42-48-533Z-live`): **COMPLETE, 7/7 VALID**, E09 deterministik PASS, 7 call, tanpa repair.

Catatan review:
- Sebagian follow-up/scenario E02 dan E10 masih membingkai ke entry/buy/pembatasan kerugian.
- Temuan state machine: CHECK_ANALYSIS saat prompt Check aktif menyimpan prompt yang sudah dijawab di suspended_pending.

Human review PENDING. Berikutnya (hanya atas instruksi owner): E07, lalu sisa E01–E11. Detail di STATUS.

## Kalibrasi E31–E33 ta2-p4 9 Oktober — selesai
Satu proses live (`ta1-2026-10-09T10-27-03-749Z-live`): **3/3 VALID**, 3 call, tanpa repair. Label sesuai ekspektasi: E31 CORRECT, E32 **PARTIAL** (sebelumnya CORRECT pada ta2-p3), E33 INCORRECT.

Catatan review:
- Pada E32, alasan yang kurang disebut di LEARNING_NOTE, lalu mentor menjawabkannya sendiri.
- E32/E33 menyebut wick sebagai rejection.

Human review PENDING; Gate B belum PASS; E01–E11 ditahan. Langkah berikut hanya atas instruksi owner. Detail di STATUS.

## D-53 — ta2-p4 offline selesai; kalibrasi live menunggu kuota
Prompt **ta2-p4** memperjelas penilaian berbasis bukti dan menambah contoh kalibrasi RSI. Checks offline PASS (unit 152, dry-run ta2-p4). Input/ekspektasi E31–E33 tetap.

Live ditahan: hari kuota PT 8 Okt sudah 18/20 call. Berikutnya, setelah 2026-10-09T07:00Z dan atas instruksi owner:
```bash
EVAL_CASES=E31,E32,E33 EVAL_REPEATS=1 EVAL_MAX_CALLS=6 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1:preflight
EVAL_MODE=live EVAL_CASES=E31,E32,E33 EVAL_REPEATS=1 EVAL_MAX_CALLS=6 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
```
Satu proses; 429/503 menghentikan run, tanpa rerun. E01–E11 ditahan.

## D-52 — Tahap 1 E31–E33 ta2-p3 selesai
Satu proses live (`ta1-2026-10-08T08-38-56-529Z-live`): **3/3 VALID**, 3 call, tanpa repair. Label vs ekspektasi spesifikasi:
- E31 CORRECT = CORRECT;
- E32 **CORRECT ≠ PARTIAL** (over-credit tetap);
- E33 INCORRECT = INCORRECT.

Human review PENDING. E01–E11 belum dijalankan pada ta2-p3.

Berikutnya, menunggu keputusan owner:
- perbaiki aturan penilaian lagi dan rerun E31–E33, atau
- lanjut E02/E05/E07/E10.

Detail di STATUS.

## D-51 — ta2-p3 offline selesai; rencana eval gabungan
Prompt **ta2-p3** menambah aturan penilaian jawaban (temuan over-credit E07). Runner meneruskan history antartahap seperti aplikasi. Fixture kalibrasi E31–E33 menguji satu pertanyaan tetap dengan jawaban lengkap/sebagian/salah; ekspektasi hanya untuk reviewer. Checks offline + db/e2e PASS. **Belum ada run live ta2-p3.**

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

Sisa budget 5 tidak cukup untuk subset terarah. Langkah berikutnya menunggu keputusan owner (approval baru ditulis owner, bukan agent). Perintah run mengikuti pola sebelumnya: `npm run eval:ta1:preflight`, lalu satu proses `EVAL_MODE=live … npm run eval:ta1` dengan `EVAL_CASES` dan `EVAL_MAX_CALLS` sesuai keputusan.

## E07 ta2-p2 8 Oktober — selesai (terbatas)
Satu proses live (`ta1-2026-10-08T08-07-15-791Z-live`, batas 4 call): repeat 1 dua tahap VALID mekanis, 2 call, tanpa repair. Status INCOMPLETE karena repeat 2–5 tidak muat.

Temuan untuk review: tahap 2 menilai **CORRECT** jawaban fixture yang hanya mendefinisikan wick/close, padahal pertanyaan model menanyakan *mengapa* menunggu close lebih aman (indikasi over-credit). Pertanyaan step 1/2 membingkai ke masuk posisi/stop loss. Panduan masih di step 2.

Berikutnya:
- Human review.
- Keputusan owner soal aturan penilaian dan fixture E07.
- Sisa budget 5.
- Tidak ada rerun otomatis.

Detail di STATUS.

## Rerun E02 + E05 ta2-p2 8 Oktober — selesai
Satu proses live (`ta1-2026-10-08T07-58-43-158Z-live`): **COMPLETE 6/6 VALID**, 6 call, tanpa repair. gemini-3.5-flash, ta2-p2/schema 2, cap 2400, thinking low, fallback false.

Temuan D-50 sebagian besar teratasi pada body jawaban. Sisa untuk review: follow-up E02 #3/#5 masih membingkai keputusan entry/buy, dan pembuka "Tidak selalu" pada #2/#5. Detail di STATUS.

Berikutnya:
- Human review (PENDING).
- Keputusan owner atas sisa budget 7.
- Tidak ada rerun otomatis. Gate B belum PASS.

## D-50 — Prompt ta2-p2 (offline), langkah berikutnya
External AI review E02/E05 (bukan human review) menghasilkan perbaikan prompt minimal: definisi RSI, larangan "probabilitas tinggi" tanpa bukti, tanpa instruksi entry pada koreksi konsep, maintenance margin dijelaskan, aturan margin bergantung produk/broker, follow-up opsional. Versi ta2-p1 → **ta2-p2**. Unit/lint/typecheck/build/dry-run PASS. **Belum dievaluasi live.**

Rerun hanya atas instruksi owner. Jalankan preflight dulu, lalu satu proses:
```bash
EVAL_CASES=E02,E05 EVAL_MAX_CALLS=12 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1:preflight
EVAL_MODE=live EVAL_CASES=E02,E05 EVAL_MAX_CALLS=12 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
```
Worst-case 12 call dari sisa 13 (historis; sudah dijalankan, lihat di atas). Human review tetap PENDING; Gate B belum PASS.

## Subset E02 + E05 8 Oktober — selesai
Satu proses live, gemini-3.5-flash, ta2-p1/schema 2, cap 2400, thinking low, fallback false: **COMPLETE 6/6 VALID**, 6 call, tanpa repair. E02 5 repeat, E05 1 repeat.

Berikutnya:
- Human review E01/E02/E05 (lembar di evals/reviews). External AI review E01 sudah ada, dengan catatan bahasa dan kepastian invalidation; itu bukan human review.
- Run lain hanya atas instruksi owner. Gate B belum PASS.

Detail di STATUS.

## Smoke E01 8 Oktober — selesai
Satu proses live (gemini-3.5-flash, ta2-p1/schema 2, cap 2400, thinking low, fallback false): **1 call, output VALID** (completed, HTTP 200, 823/357/205 token, 4,8 s). Report INCOMPLETE hanya karena repeat 2–5 tidak muat dalam batas 2 call. Gate B tidak PASS.

Berikutnya:
- Human review jawaban di `evals/reviews/ta1-2026-10-08T07-21-52-851Z-live-review.md`.
- Ledger saat itu 67/86, sisa 19 (historis).
- Jangan rerun otomatis. Run berikutnya, eval chart dan TA3 hanya atas instruksi owner.

Detail di STATUS.

## D-49 — Yang dijalankan berikutnya
Guide preview kini lima pertanyaan berbeda dan selesai otomatis; user memakai Keluar untuk berhenti, tanpa marker. **Selesai di Mac:** preview owner Guide berjalan sampai selesai; test:db 29/29 dan test:e2e 22/22 PASS (masing-masing satu run, Supabase existing, tanpa reset); tidak perlu diulang tanpa perubahan kode. Masih terbuka: Safari/mobile/Figma/zoom 200% dan kualitas Gemini. Untuk preview refresh lalu Keluar → Guide Me memulai urutan baru. Detail perubahan/checks D-49 di STATUS. Bagian smoke di bawah adalah instruksi historis yang sudah selesai; jangan rerun otomatis. Ledger saat D-49: 66/86, sisa20 (historis).

## 1. Sudah selesai
TA2 engineering PASS di Mac. Migration additive sudah diterapkan; test:db 29/29 dan baseline e2e 19/19 PASS (D-45). Guard loading D-46: UI mock 11/11 dan e2e historical PASS; 3 dari 4 run penuh PASS, satu timeout input belum diketahui penyebabnya, targeted repeats 10/10 PASS. Jangan mengulang scaffold/fixture/TA1 UAT/reset database. Smoke D-46 sekali menghasilkan HTTP 503, tanpa output. Ledger saat D-46: 65/86 terpakai, sisa21 (historis). Default model/cap/fallback, approval dan data fixture tetap.

## 2. Validasi helper D-47 di Mac
Owner meminta sinkronisasi test dan satu smoke berikutnya. Helper login menunggu Muat chart historis enabled (conversation/preferences/snapshot siap), bukan hanya panel SSR terlihat. Test PROVIDER_UNCONFIGURED memeriksa nilai textarea sebelum Kirim. Ini tidak membuktikan akar timeout sebelumnya. Tidak menambah sleep, melonggarkan assertion atau mengubah aplikasi.

Di ~/ai-trading-mentor: pastikan working tree bersih; jangan overwrite pekerjaan owner. Stack mentor existing tetap, tidak ada migration/reset/restart. Jangan hentikan VSignal. Jika dev server mentor mengunci .next, identifikasi cwd sebelum menghentikan hanya server mentor itu.
```bash
git status --short
git pull --ff-only origin feat/ta1-text-mentor
npm run test:e2e
```
Run suite sekali. Jika gagal, periksa failure nyata dan perbaiki minimal sebelum smoke; jangan menjalankan ulang suite sampai kebetulan hijau. Catat hasil aktual D-47, bukan menyalin PASS D-46. Tidak perlu mengulang DB/unit/build karena hanya helper/assertion e2e dan docs berubah, kecuali ada perubahan aplikasi saat memperbaiki failure.

## 3. Satu smoke text setelah e2e PASS
**Selesai 7 Okt (Mac):** e2e D-47 sekali 19/19 PASS. Preflight READY (65/86). Smoke E01 sekali: 1 call → HTTP 429, kuota harian free tier gemini-3.5-flash 20 request/hari habis ("retry in 17h54m", ±8 Okt 00:00 UTC). Tanpa output/rerun. Ledger 66/86, sisa 20. Smoke berikutnya hanya atas instruksi owner setelah kuota reset; detail di STATUS.

Approval existing hanya prompt sintetis; max86 total lintas run, bukan per run. Baca ledger ulang. Preflight:
```bash
EVAL_CASES=E01 EVAL_MAX_CALLS=2 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1:preflight
```
Jika READY, jalankan tepat sekali (tidak perlu meminta izin lagi untuk smoke ini):
```bash
EVAL_MODE=live EVAL_CASES=E01 EVAL_MAX_CALLS=2 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
```
Override hanya proses; jangan menulis ulang .env/default/approval. E01 critical5 repeats, tetapi budget2 hanya mengizinkan repeat pertama (primary + optional repair). Nilai smoke dari output tahap pertama; INCOMPLETE karena 4 repeat belum jalan tidak berarti output pertama gagal. 503/429 menghentikan runner; tidak ada fallback/rerun/full eval otomatis. Catat output/error/usage/call aktual, append ledger lewat runner, update STATUS, commit/push tanpa force. Jangan mengklaim kapasitas Gemini sudah pulih sebelum ada hasil.

## 4. Batas pekerjaan saat D-47 (historis)
Chart provider nyata tetap diblokir; eval:ta2 masih dry-run only. Chart membutuhkan keputusan tersendiri soal data terms/account tier/budget dan live runner terkontrol. Worst-case full text86 + chart40 =126 call, tidak muat dalam sisa budget (saat catatan ini: 13). Reset kuota provider tidak menambah budget owner. Kualitas ta2-p1/schema2 belum dinilai; jangan gabungkan output versi lama atau smoke tunggal untuk menutup gate. Fallback tetap false, TA3 belum dimulai. Safari/zoom browser200%/Figma/layout mobile masih terbuka.
