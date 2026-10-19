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
- **Mobile (< 1024 px):** chart di atas (maks 40dvh, 34dvh bila tinggi ≤ 900 px, scroll di dalam chart), mentor di bawah; app = satu viewport (`100dvh`), hanya chart dan percakapan yang scroll (`overscroll-behavior: contain`); `interactive-widget=resizes-content` agar composer tetap terlihat saat keyboard terbuka. Placeholder chart kosong disembunyikan; selama panel composer (Mode/Detail gambar/Periksa label) terbuka, area chart memberi ruang lalu kembali saat ditutup.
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
- Di 390×844 dengan chart dimuat dan badge TEST PROVIDER, area percakapan ±130–165 px; tanpa badge (Preview) sedikit lebih besar. Keyboard virtual tidak dapat diuji di browser desktop (diandalkan `interactive-widget` + layout 100dvh; perlu cek perangkat nyata).
- Logo: wordmark teks; nama/merek "A/URUM" di Figma menunggu keputusan owner.
- Belum di-deploy; AI tetap off.
