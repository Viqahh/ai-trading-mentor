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
