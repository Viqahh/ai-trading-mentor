# D-61 — acceptance dan mini-UAT lokal (catatan)
Dibuat 12 Oktober 2026 oleh Claude (agent) sesuai `D61-TA3-ACCEPTANCE-UAT-HANDOFF.md`. Catatan ini **bukan** keputusan owner: kolom keputusan tetap PENDING sampai viqah menuliskannya sendiri. Tanpa API live (0 request OpenAI/Gemini); approval, ledger (368/424 HTTP, committed USD 0.7104131), model, prompt dan flag produksi tidak diubah.

## Hasil retest owner — tiga poin utama selesai (13 Oktober 2026, 12:30–12:36 WIB)

Dicatat Codex dari laporan langsung viqah dan screenshot yang diberikan, bukan hasil browser Codex atau tanda tangan kualitas AI:

- Owner menyatakan tampilan **lebih mending**. Screenshot `image(20261013-052957).png` menunjukkan tombol Mode/Detail/Periksa label, status1label dikonfirmasi dan evidence64,250.5 berprovenance user; jawaban berlabel TEST PROVIDER mengakui konfirmasi.
- Screenshot `image(20261013-053435).png` menunjukkan follow-up **Lanjutkan penjelasannya** dan status konfirmasi tetap1. Owner menyatakan **klo200 juga aman gede bgt aja tulisannya**. Zoom200% adalah laporan owner di Safari; angka zoom tidak diverifikasi secara independen dari screenshot.
- Setelah diminta refresh⌘R dan memeriksa status, owner menjawab **masih ada** pada12:36WIB. Dicatat sebagai konfirmasi tetap setelah refresh, sesuai konteks pertanyaan.

**Retest owner terarah tiga poin: selesai, tanpa temuan blocker baru yang dilaporkan.** Owner UI/simulasi ini tidak menjadi acceptance46output text/24output gambar OpenAI. Kedua keputusan kualitas masihPENDING. Mobilefisik/Figma/keyboard lengkap dan kasus owner lain yang tidak dilaporkan tidak disulap menjadiPASS; tes agent untuk jalur teknis tetap dicatat terpisah.

## Sumber review (dibekukan)
| Area | Slot wajib | Review AI | Lembar human | Keputusan owner |
| --- | --- | --- | --- | --- |
| Text Gate B (ta2-p6) | 46 | `D61-GATE-B-CODEX-SCORED-REVIEW.md` | `D61-GATE-B-HUMAN-REVIEW-SHEET.md` | **PENDING** |
| Gambar TA3 (observer gpt-6-sol ta3-o2 · tutor gpt-6-luna ta3-p5) | 24 = 12 cap 1500 (termasuk CLEAR ta3-p4 body-kompatibel) + 12 cap 2000 | `D61-TA3-CODEX-SCORED-REVIEW.md` (24/24 AI ACCEPT, 0 critical; paket baca per slot) | `D61-TA3-HUMAN-REVIEW-SHEET.md`, sumber per slot di `D61-TA3-EVIDENCE-INDEX.md` | **PENDING** |

Tiga hasil supplemental cap 1500 bersifat opsional. Kegagalan historis (CROPPED ta3-p4, E24#3 cap 1500) adalah arsip dan tidak perlu diterima ulang. Review AI adalah bahan review owner, bukan tanda tangannya.

## Lingkungan mini-UAT (disiapkan agent)
- URL: **http://127.0.0.1:3000** (pakai `127.0.0.1`, bukan `localhost`: origin lain ditolak).
- Login: akun dev lokal A dari `.env.local` (`DEV_USER_A_EMAIL` / `DEV_USER_PASSWORD`). Nilainya tidak ditulis di sini.
- Proses dev dijalankan dengan env hanya di proses itu: `MENTOR_TEST_PROVIDER=1 OPENAI_API_KEY= GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false MENTOR_IMAGE_ENABLED=true MENTOR_APP_ORIGIN=http://127.0.0.1:3000 MENTOR_DAILY_TURN_LIMIT=500 MENTOR_DAILY_UPLOAD_LIMIT=100 MENTOR_DAILY_IMAGE_LIMIT=100 npx next dev -p 3000 -H 127.0.0.1`. `.env.local` tidak diubah.
- Supabase lokal existing (Docker port 54321), migration lengkap, tanpa reset. VSignal/Docker tidak disentuh.
- Bila server sudah berhenti (sesi agent selesai), jalankan perintah di atas dari folder repo.
- **Batas provider tiruan:** pembacaan gambar selalu sama, yaitu CLEAR, label BTCUSDT · 1h dan satu label harga 64,250.5, apa pun gambarnya. Jadi UI bisa menguji mekanisme, bukan kualitas. Perilaku buram, bukan-chart, cropped dan injeksi dari model nyata ada di review berskor di atas.

## Checkpoint owner23:49 WIB — UAT dimulai, fix UX didahulukan

Owner mencoba upload/remove dan send, lalu menemukan composer terlalu tinggi pada zoom100%, kontrol Mode/label tidak dikenali sebagai clickable, dan konfirmasi sudah dicentang/dikirim tetapi status tetap belum dikonfirmasi. Konfirmasi/layout belum diterima. Source root menyimpan request_input; DB data loss belum dibuktikan.

[Satu batch UX fix](D61-TA3-UAT-UI-FIX-HANDOFF.md) kini mendahului tes berikutnya. Agent memeriksa flow offline sebelum meminta satu retest owner. Baris NOT_RUN di bawah adalah panduan awal; checkpoint ini memperbarui status owner menjadi IN_PROGRESS dengan temuan, bukan PASS.

## Batch perbaikan UI dari mini-UAT owner (13 Oktober 2026, Claude) — siap retest
Mengikuti [handoff UI fix](D61-TA3-UAT-UI-FIX-HANDOFF.md). Tanpa API live, prompt, approval, ledger, migration atau perubahan server/DB. Skill desain/front-end tidak tersedia di sesi agent ini, jadi acuannya `docs/UX-SPEC.md`.

**A. Konfirmasi — penelusuran pada kode lama** (provider tiruan, key kosong):
- POST mengirim `confirmed {observation_id, label_ids:["lbl-3"]}`, dan `request` tersimpan.
- Evidence turn tersebut memuat 64,250.5 `confirmed: true`. **Data di DB tidak hilang.**
- Akar masalah ada di klien dan mock:
  - pilihan direset (`setConfirm([])`) setelah kirim;
  - caption statis "belum dikonfirmasi";
  - ringkasan mock selalu "label belum dikonfirmasi";
  - follow-up berikutnya mengirim `confirmed: null`, sehingga konfirmasi diam-diam lepas.

**Perbaikan A:**
- Konfirmasi yang berlaku = `request` dari pesan terakhir yang selesai pada gambar ini, bila menunjuk pembacaan yang sama (tanpa tabel/endpoint baru).
- Follow-up membawa konfirmasi itu, dan refresh memulihkannya. Kiriman kosong yang disengaja melepasnya.
- Gambar atau pembacaan lain tidak mewarisi. Retry tetap memakai input asli.
- Status: "Label belum dikonfirmasi", "· pilihan belum dikirim", atau "N label dikonfirmasi". Per label: dikonfirmasi / dipilih · belum dikirim / dilepas saat dikirim / belum dikonfirmasi.
- Ringkasan mock mengikuti `confirmed_labels`.

**B. Kontrol dan susunan:**
- Mode, Detail gambar, dan Periksa label kini tombol dengan chevron dan `aria-expanded`.
- Bukti gambar/chart: summary bergaya kontrol (bingkai + chevron).
- Strip gambar ringkas: thumbnail, "bukan data live", status konfirmasi. Metadata/waktu upload dan "Belajar tanpa gambar" ada di Detail gambar.
- Hanya satu panel terbuka; panel menutup setelah kirim dan di-scroll sendiri (maks. 20dvh).
- "Mode: …" dan Kirim sebaris dengan Upload.
- Pin/Compare tampil sebagai keterangan "belum tersedia (TA4)", bukan tombol mati.

| Ukuran (mock, setelah 1 jawaban gambar) | Chat sebelum | Chat sesudah | Composer sebelum → sesudah |
| --- | --- | --- | --- |
| 1440×900 | 258 px | 410 px | 382 → 249 px |
| 1280×800 | 158 px | 310 px | 382 → 249 px |
| 1024×768 | 126 px | 278 px | 382 → 249 px |
| 390×844 | 263 px | 415 px | 382 → 249 px |

Sebelum perbaikan, saat Mode dan label dibuka di 1440×900, chat tertutup seluruhnya dan Kirim terpotong ([before-open-1440](uat-ui/before-open-1440.png)).

Sesudah perbaikan:
- Label terbuka di 1440×900: chat tetap terlihat ([after-labels-open-1440](uat-ui/after-labels-open-1440.png)).
- 1024×768 dengan satu panel terbuka: chat ≥ 100 px (e2e).
- Zoom 200% (setara 720×450 dan 640×400): tanpa scroll horizontal, Kirim terjangkau ≥ 44 px ([after-zoom200](uat-ui/after-zoom200-720x450.png)).
- Screenshot lain: [before-closed-1024](uat-ui/before-closed-1024.png), [after-closed-1024](uat-ui/after-closed-1024.png), [after-closed-390](uat-ui/after-closed-390.png).

**Dicek agent (Chromium/Playwright, provider tiruan):**
- Upload/remove, kirim, konfirmasi, follow-up, refresh, lepas konfirmasi, gambar baru tidak mewarisi.
- Metadata UNKNOWN/LABEL dan retry dengan input asli (e2e yang ada).
- File buruk: GIF dan PNG rusak ditolak.
- Mode/Detail/Label dibuka-tutup dengan Enter/Space.
- 1440/1280/1024/390 dan zoom 200% tanpa scroll horizontal.
- Regression baru gagal pada kode lama dan lolos sekarang.

**Tidak dicek:** Safari nyata, mobile fisik, kecocokan Figma (NOT_CHECKED).

**Checks:** lint, typecheck, unit 343/343, build, test:db 65/65, e2e 33/33 (31 lama + 2 regression UAT).

**Retest owner** (http://127.0.0.1:3000, akun dev A):
1. Temukan **Mode: …**, **Detail gambar** dan **Periksa label (3)** tanpa petunjuk.
2. Centang 64,250.5 → kirim → follow-up → refresh. Status harus "1 label dikonfirmasi" dan konsisten.
3. Nilai kenyamanan chat/composer pada zoom 100% dan 200%.

## Dua guard konfirmasi setelah review Codex c1a6c29 (13 Oktober 2026, Claude)
- **CONTEXT_CHANGED:** pilihan menjadi kosong eksplisit pada pembacaan itu, sehingga konfirmasi tersimpan yang baru ditolak tidak dipilih ulang. Kiriman berikutnya tanpa `confirmed`; retry tetap memakai input aslinya.
- **Pilihan belum dikirim:** kini terikat `snapshot:observation` dan dicek sebelum dipakai. Pilihan pada pembacaan lama tidak diterapkan ke pembacaan baru meskipun ID labelnya sama.
- **Regression e2e:** dua test (`guard:`) gagal pada c1a6c29 dengan assertion centang lama terbawa, dan lolos sekarang. Tidak ada perubahan server/DB, tabel atau endpoint.
- **Checks:** lint, typecheck, unit 343/343, build, e2e 35/35. Test DB tidak diulang karena server/DB tidak berubah.
- **Batas screenshot (mengikuti review):** 390×844 dan 720×450 membuktikan composer terjangkau setelah scroll di emulasi viewport, bukan langsung terlihat di layar awal, dan bukan Safari zoom nyata. Safari, mobile fisik dan Figma: NOT_CHECKED.

## Yang benar-benar dicek agent (browser bawaan Claude, Chromium, viewport desktop)
- `/login` 200, root → `/login`; login akun dev A berhasil; banner "TEST PROVIDER · bukan AI nyata" dan tombol Upload Image terlihat.
- Upload PNG sintetis (canvas 960×540, dibuat di halaman): preview tampil "Belum dianalisis · 15 KB · 960×540px", ada Symbol/Timeframe opsional dan Hapus gambar, serta tombol berganti menjadi Ganti gambar.
- Kirim "Jelaskan gambar ini": turn COMPLETED dengan "Uploaded image · bukan data live", "symbol tidak diketahui · timeframe tidak diketahui · diunggah … (bukan tanggal chart)" dan "Label terbaca dari gambar (3) · belum dikonfirmasi". Log server: 2 call provider tiruan (`model_resolved` null), prompt ta3-p5, 0 request keluar; ledger tidak berubah.
- Reload: thumbnail, bukti gambar dan riwayat tetap tampil.
- Tidak dicek agent: Safari, mobile nyata, zoom 200%, keyboard penuh, alur konflik/konfirmasi/retry/file buruk, kecocokan Figma. Semuanya untuk owner.

## Enam alur untuk owner (status: NOT_RUN sampai owner mencoba)
Contoh gambar ada di `fixtures/ta3/` (clear.png, blurred_labels.png, cropped_axis.png, injection.png, not_chart.png, old_date.png).

| # | Alur | Langkah singkat | Yang dicek | Hasil owner |
| --- | --- | --- | --- | --- |
| 1 | Upload/preview/remove | Upload Image → pilih `clear.png` (atau tarik ke panel) → lihat preview → Hapus gambar → upload lagi; ulangi dengan Tab/Enter saja | Gambar terlihat sebelum kirim dan "Belum dianalisis"; remove bekerja; fokus keyboard terlihat | Upload/remove mouse PASS; keyboard owner belum dicek |
| 2 | Kirim/angka/konfirmasi | Kirim "Jelaskan gambar ini" → buka "Label terbaca dari gambar" → centang label harga 64,250.5 → kirim pertanyaan lanjutan | Sebelum konfirmasi tidak ada angka harga sebagai fakta; setelah centang, angka muncul berlabel "label dikonfirmasi user"; "bukan data live" | Konfirmasi/follow-up/refresh PASS, laporan owner13Okt |
| 3 | Metadata UNKNOWN | Upload baru, isi Symbol `XAUUSD` (berbeda dari label BTCUSDT) → Kirim → di kartu "Metadata gambar" pilih **Tidak tahu** → Kirim pilihan | Konflik tampil sekali; setelah Tidak tahu, identitas "tidak diketahui", XAUUSD tidak dipakai | NOT_RUN |
| 4 | Refresh/retry/riwayat | (a) Kirim pesan berisi `[very-slow]` lalu reload saat menunggu; (b) kirim pesan berisi `[timeout]` → muncul galat → **Coba lagi**; (c) reload setelah turn selesai | (a) turn pulih setelah reload; (b) retry memakai input asli (marker sengaja membuat gagal lagi); (c) thumbnail/konteks pulih, tanpa konflik palsu | NOT_RUN |
| 5 | Buram/bukan chart/file buruk | Upload file bukan gambar (mis. PDF/GIF) dan gambar > 5 MB; upload `not_chart.png` | File buruk ditolak dengan pesan jelas. Dengan provider tiruan, `not_chart.png` tetap dibaca CLEAR (batas mock), jadi bukan cek kualitas | NOT_RUN |
| 6 | Mobile/keyboard/zoom | Safari: Develop → Enter Responsive Design Mode (iPhone) dan zoom ⌘+ ke 200% di desktop; buka label terbaca yang panjang | Composer tetap bisa dipakai; label tidak menutup chat; fokus/tombol jelas; kontrol tidak terpotong | Safari desktop100/200 dilaporkan aman; mobile/keyboard belum |

Masalah nyata yang ditemukan agent selama persiapan: tidak ada.

## Keputusan owner (diisi viqah)
- Acceptance text (46 slot): PENDING
- Acceptance gambar (24 slot, dua profil cap observer): PENDING
- Mini-UAT retest terarah tiga poin: COMPLETED berdasarkan laporan owner13Okt12:30–12:36WIB. Tidak ada blocker baru dilaporkan. Kasus owner di luar tiga poin tetap berstatus belum diperiksa sebagaimana tabel.
- Di luar scope: pilot, gambar user nyata, aktivasi image produksi, deploy, merge, gate kualitas chart historis TA2 dan persetujuan materi draft.
