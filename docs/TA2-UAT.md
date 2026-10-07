# TA2 renderer/UI verification
7 Oktober 2026 · D-44 · Pelaksana Codex (agent), bukan review manusia.

Actual MentorApp/HistoricalChart/RulesDrawer components berjalan lewat Vite 8.3.2 dan Playwright Chromium 153.0.8010.0. Semua API mentor dimock; prompt/draft/state memakai fungsi backend dan provider tiruan Node. Tidak ada Auth bypass atau mock route pada aplikasi produksi. Ini bukan bukti Next route/Supabase/cookies end-to-end.

| Uji | Hasil | Bukti |
| --- | --- | --- |
| Load → Explain → evidence/annotation | PASS | Canvas native, close 2281.48455224, reference 2292.45439017, marker #1 backend; tombol Explain disabled tanpa snapshot |
| Refresh | PASS | Snapshot ID sama, history tervalidasi, capture/provider tidak dipanggil ulang |
| Guide context mismatch → restore → answer → EXIT | PASS | Text-only answer 409 sebelum provider; restore source benar, step2, EXIT melepas pending |
| 1440×900 | PASS | Native chart, keyboard membuka candle/source, composer visible, chat at bottom, no horizontal page overflow, resize |
| 1024×768 | PASS | Sama, viewport nyata; ticks HH:mm dan UTC/date header |
| 390×844 | PASS | Panel dalam jangkauan setelah scroll; mobile tetap layout stacked. Table mempunyai scroll lokal, source wrap, chat at bottom |

6 tests pada tests/ui/historical.test.ts; pageErrors kosong (termasuk ResizeObserver). Screenshot di docs/uat/ta2/1440x900.png, 1024x768.png dan 390x844.png. Nama adalah viewport CSS; screenshot full-page boleh lebih tinggi daripada viewport. Capture sebelum resize kedua, bukan foto viewport setelah ukuran diubah.

Review visual menemukan tick date/UTC terlalu panjang pada chart sempit. Formatter ticks diperpendek ke HH:mm; header/tooltip/detail tetap waktu UTC lengkap dan data/source tidak berubah. Explicit canvas height mempertahankan ukuran resize tanpa loop autoSize. Tidak menutupi/menelan error browser.

Yang belum teruji: Safari, zoom browser 200% sebenarnya, kesetaraan final Figma, user manusia, real model. Next/Auth/Supabase stack diuji D-45 di Mac: test:db 29/29 dan test:e2e 19/19 PASS (Chromium/Playwright). Gate TA2 engineering PASS; AI quality NOT_RUN. Screenshot provider tiruan tidak membuktikan jawaban Gemini atau curated trading knowledge.

## D-46 — loading guard regressions (7 Oktober 2026)
UI suite kini11 PASS, API mock seluruhnya: 5 kasus baru menahan response lewat promise (tanpa jeda waktu arbitrer): delayed POST capture, delayed GET Guide restore, delayed GET refresh, delayed GET resume, GET restore error503 lalu retry. Buttons disabled, Enter/direct submit tidak mengirim turn, draft tetap, state/provider tidak berubah selama loading; setelah selesai resume tepat1 action dan jawaban menjadi langkah2. Error membuka kembali restore/exit, tidak menghapus pending.
Negative proof: source D-45 gagal karena Kirim enabled; menghapus post guard saja menghasilkan2 POST prematur sehingga regression gagal; fix PASS. PageErrors kosong. Full Next/Supabase e2e case yang sama diperkuat, tetapi run D-46 NOT_RUN di Work; D-45 full-stack19 PASS tidak diklaim sebagai run ulang D-46. Screenshots D-44 dipertahankan, bukan bukti visual loading baru. Tidak ada Gemini/human/Safari/zoom200%/Figma claim baru.

## D-46 Mac dan D-47 readiness
Mac menjalankan suite full stack D-46: 3/4 run PASS19/19; satu timeout input belum diketahui penyebabnya, targeted10/10 PASS. Guard historical PASS. D-47 helper menunggu tombol Muat chart historis enabled dan test error memeriksa nilai textarea; run full stack D-47 belum dilakukan di Work. Smoke D-46 menghasilkan503 tanpa output, bukan bukti kualitas AI.
