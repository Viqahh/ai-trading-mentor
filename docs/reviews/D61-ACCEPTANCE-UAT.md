# D-61 — acceptance dan mini-UAT lokal (catatan)
Dibuat 12 Oktober 2026 oleh Claude (agent) sesuai `D61-TA3-ACCEPTANCE-UAT-HANDOFF.md`. Catatan ini **bukan** keputusan owner: kolom keputusan tetap PENDING sampai viqah menuliskannya sendiri. Tanpa API live (0 request OpenAI/Gemini); approval, ledger (368/424 HTTP, committed USD 0.7104131), model, prompt dan flag produksi tidak diubah.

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
| 1 | Upload/preview/remove | Upload Image → pilih `clear.png` (atau tarik ke panel) → lihat preview → Hapus gambar → upload lagi; ulangi dengan Tab/Enter saja | Gambar terlihat sebelum kirim dan "Belum dianalisis"; remove bekerja; fokus keyboard terlihat | NOT_RUN |
| 2 | Kirim/angka/konfirmasi | Kirim "Jelaskan gambar ini" → buka "Label terbaca dari gambar" → centang label harga 64,250.5 → kirim pertanyaan lanjutan | Sebelum konfirmasi tidak ada angka harga sebagai fakta; setelah centang, angka muncul berlabel "label dikonfirmasi user"; "bukan data live" | NOT_RUN |
| 3 | Metadata UNKNOWN | Upload baru, isi Symbol `XAUUSD` (berbeda dari label BTCUSDT) → Kirim → di kartu "Metadata gambar" pilih **Tidak tahu** → Kirim pilihan | Konflik tampil sekali; setelah Tidak tahu, identitas "tidak diketahui", XAUUSD tidak dipakai | NOT_RUN |
| 4 | Refresh/retry/riwayat | (a) Kirim pesan berisi `[very-slow]` lalu reload saat menunggu; (b) kirim pesan berisi `[timeout]` → muncul galat → **Coba lagi**; (c) reload setelah turn selesai | (a) turn pulih setelah reload; (b) retry memakai input asli (marker sengaja membuat gagal lagi); (c) thumbnail/konteks pulih, tanpa konflik palsu | NOT_RUN |
| 5 | Buram/bukan chart/file buruk | Upload file bukan gambar (mis. PDF/GIF) dan gambar > 5 MB; upload `not_chart.png` | File buruk ditolak dengan pesan jelas. Dengan provider tiruan, `not_chart.png` tetap dibaca CLEAR (batas mock), jadi bukan cek kualitas | NOT_RUN |
| 6 | Mobile/keyboard/zoom | Safari: Develop → Enter Responsive Design Mode (iPhone) dan zoom ⌘+ ke 200% di desktop; buka label terbaca yang panjang | Composer tetap bisa dipakai; label tidak menutup chat; fokus/tombol jelas; kontrol tidak terpotong | NOT_RUN |

Masalah nyata yang ditemukan agent selama persiapan: tidak ada.

## Keputusan owner (diisi viqah)
- Acceptance text (46 slot): PENDING
- Acceptance gambar (24 slot, dua profil cap observer): PENDING
- Mini-UAT: IN_PROGRESS; upload/remove dan send dicoba owner, konfirmasi/layout memiliki temuan; alur lainnya belum diselesaikan owner.
- Di luar scope: pilot, gambar user nyata, aktivasi image produksi, deploy, merge, gate kualitas chart historis TA2 dan persetujuan materi draft.
