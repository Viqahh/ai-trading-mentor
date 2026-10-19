# TA6 M3 — UI/UX workspace dan Learning Hub (IMPLEMENTED offline, 19 Oktober 2026)

Sumber desain (owner, 19 Okt): sketsa desktop + mobile (struktur/navigasi) dan lima screenshot Figma "AI Trading Mentor UI Design v2" (tema/komponen/gaya). Prioritas: sketsa > Figma > kontrak aplikasi yang berjalan (kemampuan). AI tetap off, signup tertutup; tanpa perubahan backend, model, prompt, guard, budget atau ledger.

## Pemetaan desain → komponen/fitur yang tersedia (dicatat sebelum implementasi)
| Elemen desain | Tersedia di app | Keputusan M3 |
| --- | --- | --- |
| Logo | — | Wordmark teks "AI Trading Mentor" (nama produk di repo); merek "A/URUM TRADE" di Figma belum ditetapkan sebagai nama produk → tidak dipakai. |
| Workspace / Learning Hub (nav atas) | percakapan + riwayat (`/api/mentor/conversations`), chart historis, upload gambar | Workspace `/` = chart + mentor; Learning Hub `/learn` = percakapan penuh tanpa chart, percakapan dan riwayat yang sama (localStorage/`?c=`), chip konteks tetap menyebut chart/gambar yang dipakai. Label "NEW" tidak dipakai. |
| Avatar akun (SS/RK) | sesi Supabase (email), Keluar akun | Menu akun: inisial dari email sesi, email, tautan Lupa/ganti password, "Keluar akun". |
| Greeting | — | Sapaan statis tanpa data pasar. |
| "Pilih mau chart apa" | satu fixture historis WETH/USDC 1h (`/api/mentor/snapshots`), mode tanpa chart, upload gambar | Pemilih konteks: "Muat chart historis" / "Belajar tanpa chart"; gambar lewat Upload di mentor. |
| Tab ticker BTC/ETH/XAU, harga, 24h high/low/volume, timeframe 15m–1W, Indicators, alat gambar, fullscreen, Market overview / My notes | **tidak ada** (hanya satu snapshot historis; bukan data live) | Tidak ditampilkan sebagai kontrol. Angka/contoh Figma tidak disalin. |
| "All systems operational", "Mentor enabled" | **tidak ada** status operasional | Tidak ditampilkan; badge TEST PROVIDER / uji AI nyata yang sudah ada tetap. |
| Chart + anotasi bernomor, resistance | `HistoricalChart` (lightweight-charts) + anotasi mentor dari envelope | Dipakai; warna tema baru; label "Historical data · not live" + waktu snapshot tetap. |
| Panel mentor: judul, subjudul, Custom Rules | ada | Dipakai, gaya baru. |
| Kartu "Active chart data / Analyzing" | chip konteks | Kartu konteks aktif (chart historis / gambar / tanpa chart) — tanpa klaim "connected/analyzing" palsu. |
| "Compare another chart", "Pin chart" | **tidak ada** (TA4) | Bukan kontrol; teks keterangan "Pin & Compare · belum tersedia (TA4)" tetap. |
| Explain Chart / Guide Me / Check My Analysis / Practice | mode yang didukung | Dipakai apa adanya (aturan enable/disable lama). |
| Step-by-step pilihan ganda (Naik/Turun/…) | Guide berbasis pertanyaan teks bebas | Tidak dibuat; jawaban tetap lewat composer. |
| Composer + Upload image + kirim | ada | Dipakai, gaya baru. |
| "Open mentor" / tutup mentor, pembatas geser | — (UI saja) | Baru: tutup/buka mentor + pembatas geser 70:30 dengan batas dan keyboard (desktop). |
| Custom Rules (checkbox, catatan, Reset, Save) | `RulesDrawer` ↔ `preferences` (gaya, panjang, 5 perilaku, topik, instruksi tambahan, reset default) | Dipakai tanpa perubahan kontrak/guard; "Explain in simple language" = gaya Sederhana; gaya visual baru. |
| Disclaimer "Untuk belajar, bukan rekomendasi jual atau beli." | ada | Dipakai. |

## Implementasi
- **Navigasi** (`MentorApp` header): wordmark, `Workspace` (`/`) dan `Learning Hub` (`/learn`) dengan `aria-current`, menu akun (inisial + email sesi, Ganti password → `/forgot`, Keluar akun). Kedua halaman memakai server component bersama `MentorPage` (izin/permit sama) dan percakapan yang sama.
- **Workspace desktop (≥ 1024 px):** grid chart | pembatas | mentor, awal 30% mentor (±70:30). Pembatas `role="separator"` (WAI-ARIA window splitter): panah kiri/kanan ±2%, Home = 50%, End = 24%, drag pointer; lebar mentor tidak pernah < 400 px (baris composer) dan ≤ 60%. Tombol "Tutup mentor" / "Buka mentor" (fokus berpindah ke kontrol lawannya); panel tetap ter-mount saat ditutup (draft input tidak hilang). Chart `lightweight-charts` `autoSize` mengikuti lebar.
- **Learning Hub:** percakapan penuh tanpa chart (maks 860 px); kartu konteks tetap menyebut chart historis / gambar + "bukan data live"; "Lihat chart di Workspace" dan "Belajar tanpa chart" untuk berpindah konteks secara eksplisit.
- **Mobile (< 1024 px):** chart di atas, mentor di bawah (direvisi — lihat *Revisi mobile*); app = satu viewport (`100dvh`), hanya chart dan percakapan yang scroll (`overscroll-behavior: contain`); `interactive-widget=resizes-content` agar composer tetap terlihat saat keyboard terbuka. Placeholder chart kosong disembunyikan; selama panel composer (Mode/Detail gambar/Periksa label) terbuka, area chart memberi ruang lalu kembali saat ditutup.
- **Visual:** token charcoal (`#0f0f0f`–`#1f1f1d`), aksen emas `#d4af57` untuk nav aktif, chip, fokus, tombol utama; bobot 400/500; jarak 4/8/12/16/24 px. Penanda "Historical chart data", waktu snapshot, "bukan data live" dan konteks aktif dipertahankan.
- **Interaksi:** empat aksi mentor = mode yang didukung (aturan enable lama); Custom Rules = `RulesDrawer` ↔ `preferences` tanpa perubahan kontrak/guard/prompt (gaya baru saja).

## Verifikasi (provider tiruan, lokal)
- **E2E baru `e2e/m3.spec.ts` (5):** navigasi + riwayat bersama + konteks chart di Hub + pindah ke tanpa chart; split awal 30%, keyboard 50/24/50, drag → 35%, chart mengecil/melebar, tutup/buka + fokus; mobile 390×844: chart di atas ≤ 40%, tinggi dokumen ≤ viewport, tanpa overflow horizontal, composer terlihat, tanpa pembatas, panel Mode memberi ruang lalu chart kembali; menu akun + keluar; status loading, AI off (`PROVIDER_UNCONFIGURED`), error retryable.
- **Baseline E2E 55** (termasuk upload gambar, label, metadata, riwayat/reload, layout 1440/1280/1024/390) tetap lolos setelah penyesuaian ruang chat.
- **Screenshot review:** `docs/reviews/m3-screens/` — 01 desktop awal, 02 chart + riwayat, 03 pembatas 42%, 04 mentor ditutup, 05 Custom Rules, 06 Learning Hub, 07 upload gambar, 08 AI off, 09 mobile awal, 10 mobile chart + chat, 11 mobile Learning Hub. Dibuat dengan akun dev lokal + provider tiruan; gambar sintetis; badge "TEST PROVIDER" dan ikon dev Next (pojok kiri bawah) hanya ada di server dev.

## Keterbatasan
- Elemen Figma tanpa kemampuan (ticker, harga, statistik 24 jam, timeframe, indikator, alat gambar, fullscreen, Market overview/My notes, status operasional, Compare/Pin, pilihan ganda step-by-step) **tidak ditampilkan sebagai kontrol**; Pin & Compare tetap keterangan TA4.
- Nilai `aria-valuenow` pembatas = persentase yang diminta; pada viewport sempit lebar nyata dibatasi minimal 400 px (mis. 24% di 1440 px = 400 px).
- Lebar/keadaan panel tidak disimpan antar-muat ulang (menghindari mismatch hidrasi); kembali ke 30% terbuka.
- Ruang percakapan mobile: lihat tabel *Revisi mobile* (versi awal ±125 px di 390×844 sudah diganti). Keyboard virtual tidak diuji di perangkat nyata — hanya disimulasikan dengan viewport pendek (lihat revisi).
- Logo: wordmark teks; nama/merek "A/URUM" di Figma menunggu keputusan owner.
- Belum di-deploy; AI tetap off.

## Revisi mobile (review owner atas 5b534ae, 19 Oktober 2026, offline)
Fokus: kenyamanan membaca di mobile, bukan sekadar muat satu layar. Tanpa perubahan backend, model, prompt, guard, budget, ledger, cloud atau deploy.

**Learning Hub — temuan:** reproduksi di 390×844, 390×667 dan 375×560: setelah navigasi selesai (`/learn`, tab Learning Hub `aria-current`) **tidak ada area chart** (`.chart`/`.historical` = 0), riwayat dan konteks chart tetap. Screenshot `11` versi awal diambil tepat setelah klik, saat URL masih `/` (tab Workspace masih bergaris bawah; Learning Hub hanya ter-hover) → **masalah screenshot, bukan implementasi**. Screenshot 11 dibuat ulang setelah URL dan konteks selesai dimuat. Desktop: E2E navigasi M3 tetap memastikan Hub tanpa chart.

**Perubahan (CSS mobile + dua toggle di `MentorApp`):**
- **Chart dapat diringkas:** tombol "Sembunyikan chart / Tampilkan chart" (`aria-expanded`, `aria-controls="chart-body"`) di baris pemilih chart; saat diringkas tersisa satu baris (Belajar tanpa chart / Gunakan chart ini + Tampilkan chart). Mode otomatis sampai pengguna memilih: chart terbuka hanya bila menjadi konteks yang dipakai **dan** tinggi viewport ≥ 720 px (ponsel pendek atau keyboard terbuka → diringkas; gambar aktif atau "Belajar tanpa chart" → diringkas). Pilihan pengguna selalu menang. Tombol "Muat chart historis" disembunyikan di mobile hanya saat chart memang konteks aktif (`aria-pressed` kini juga false bila gambar yang aktif, sehingga jalan kembali ke chart tetap ada); header chart tetap memuat simbol · timeframe · UTC, "Historical chart data" dan waktu snapshot. Chart terbuka dibatasi 32dvh (34dvh di layar pendek), canvas 120–170 px.
- **Kartu konteks satu baris:** chip simbol/timeframe + penanda historis/gambar dan tombol **Detail**; Detail membuka "Snapshot … · bukan data live" (dan, di Hub, tautan ke Workspace / Belajar tanpa chart). Baris kedua: "Pin & Compare · belum tersedia (TA4)" + "Custom rules active". Desktop tidak berubah (detail selalu tampil, toggle disembunyikan).
- **Head mentor satu baris:** disclaimer "Untuk belajar, bukan rekomendasi jual atau beli." tetap terlihat di kiri, Custom Rules di kanan; judul panel tetap ada untuk pembaca layar (logo sudah menyebut nama).
- **Saat mengetik di layar sangat pendek (≤ 560 px, mis. keyboard terbuka):** chart memberi ruang selama textarea fokus, kembali saat blur. Panel composer (Mode/Detail gambar/Periksa label) tetap mengambil ruang chart seperti sebelumnya.

**Ruang percakapan (`.conversation`, px; dev server dengan badge TEST PROVIDER 82 px — di Preview tanpa badge topbar 52 px, +30 px untuk percakapan):**

| Viewport · keadaan | Sebelum (5b534ae) | Sesudah |
| --- | --- | --- |
| 390×844 · chart terbuka | 125 | 238 |
| 390×844 · chart diringkas | — | 447 |
| 390×844 · Learning Hub | 436 | 524 |
| 390×667 · chart (default) | 24 | 270 (otomatis diringkas) |
| 390×667 · chart dibuka pengguna | — | 104 |
| 390×667 · Learning Hub | 215 | 347 |
| 375×560 · chart (default) | 24, halaman 622 > 560, composer terpotong | 146 (diringkas), halaman = 560 |
| 375×560 · sedang mengetik | — | 207 (chart memberi ruang) |
| 375×560 · chart dibuka pengguna | — | 24 (pilihan pengguna; mengetik → 207) |
| 375×560 · Learning Hub | 152 | 207 |

Semua keadaan: tinggi dokumen = viewport, tanpa overflow horizontal, composer di dalam viewport, hanya chart/percakapan/panel yang scroll di dalam (`overscroll-behavior: contain`).

**Verifikasi (provider tiruan, lokal):**
- Regression baru `e2e/m3.spec.ts` "mobile comfort" (gagal pada 5b534ae): 390×844 chart terbuka → percakapan ≥ 200 px; diringkas → ≥ 400 px, fokus tetap di tombol; kartu konteks memuat "Historical chart data", detail tersembunyi lalu terbuka lewat Detail; disclaimer terlihat; 375×560 setelah reload → chart otomatis diringkas, halaman muat, composer terlihat, percakapan ≥ 120 px; pesan panjang sambil mengetik → chart memberi ruang, Kirim terlihat; blur → chart kembali; kembali ke 390×844 → chart terbuka; upload gambar → chart diringkas dan "Muat chart historis" muncul lagi. Tes split desktop ditambah: toggle mobile tersembunyi dan detail konteks tetap tampil di desktop (bug sementara saat revisi: aturan `.disclosure` menimpa `display:none`).
- Baseline E2E tetap lolos tanpa assertion dilonggarkan (TA4 terlihat di 390×844, 30 label, Mode/Detail gambar/Periksa label ≥ 100 px, layout 1440/1280/1024/390, upload, riwayat, status).
- `test:ta2-ui`: satu tes gagal **sebelum revisi ini** (sejak c1a6c29, 13 Okt: selektor `.modes summary` basi setelah Mode menjadi tombol Toggle). Selektor diganti ke tombol "Pilih mode" — maksud tes sama → 12/12.
- **Simulasi vs perangkat nyata:** layar pendek dan keyboard hanya **disimulasikan** dengan viewport Playwright (390×667, 375×560) dan fokus textarea; keyboard virtual iOS/Android, `interactive-widget=resizes-content` dan perilaku toolbar Safari **belum diuji di perangkat nyata**.

**Screenshot** (`docs/reviews/m3-screens/`, dibuat ulang; badge dev Next disembunyikan): 01–08 desktop (02 chart + riwayat, 06 Learning Hub), 09 mobile awal, 10 mobile chart terbuka, 11 mobile Learning Hub, 12 chart diringkas, 13 Detail konteks, 14 panel Mode, 15a jawaban gambar, 15 Detail gambar, 16 Periksa label, 17 Custom Rules, 18 375×560 (otomatis diringkas), 19 375×560 mengetik pesan panjang, 20 AI off, 21 loading, 22 jawaban panjang.

**Keterbatasan revisi:**
- Di layar ≤ 560 px, bila pengguna sengaja membuka chart, percakapan hanya ±24 px sampai mulai mengetik atau chart diringkas lagi.
- Pilihan ringkas/buka dan Detail tidak disimpan antar-muat ulang (kembali ke mode otomatis).
- Saat berpindah Workspace ↔ Hub, konteks chart dimuat ulang sebentar ("Memuat chart…", kirim nonaktif sejenak) — perilaku M3 yang ada.
- Setelah error AI off, indikator "Menyusun jawaban…" bisa terlihat sesaat bersama alert selama percakapan dimuat ulang (perilaku lama, < 1,5 detik).
- Badge TEST PROVIDER (dev) memakan 30 px; tidak tampil di Preview selama AI off.
