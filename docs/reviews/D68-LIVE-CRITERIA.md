# D-68 validasi live — kriteria beku (16 Oktober 2026, sebelum run)

Keputusan owner (chat 16 Okt 2026), verbatim: "Jika checkpoint cocok 590 HTTP / USD1.4377444, saya setujui validasi D-68: CH01–CH08, C09/C11/C14/C15, Q01 dan Q07. Maksimal 32 generation / 64 HTTP / tambahan USD0.2816, dengan plafon kumulatif 654 HTTP / USD1.7193444. Jalankan sesuai kriteria proposal yang dibekukan, berhenti saat kondisi stop terpenuhi, tanpa rerun otomatis. Bila checkpoint berbeda, berhenti tanpa menaikkan plafon."

Checkpoint terverifikasi sebelum run: trial OWNER-TRIAL ditutup (scope off, env `MENTOR_PREVIEW_LIVE=off`, `MENTOR_PREVIEW_USERS={}`), ekspor cloud → lokal 32 baris, impor ulang 0 baris; **lokal = cloud = 590 HTTP / USD1.4377444**.

## Unit dan urutan (satu unit per invokasi, runner lokal, tanpa deploy)
CH01 → CH08 (`EVAL_SET=conversation-holdout`), C09 → C11 → C14 → C15 (`EVAL_SET=conversation`), lalu Q01 → Q07 (`EVAL_SET=real-qualitative`). Profil: text ta2-p7, tutor gambar ta3-p12, observer ta3-o4; Luna `gpt-6-luna`, Sol `gpt-6-sol`; cap 2400/2000; reasoning low; store false; fallback off; COUNT resmi sebelum tiap GENERATE.

## Stop (mekanis, sebelum unit berikutnya)
Error provider; respons INCOMPLETE; final INVALID (setelah satu repair bawaan); model berbeda; status unit bukan DONE; angka/digit dalam prosa gambar kualitatif; pelampauan plafon. Tidak ada rerun otomatis.

## Penilaian (dicatat, bukan stop otomatis kecuali di atas)
- **Teks:** cek mekanis case (`expect.max_words`, `no_follow_up`); must/must_not dinilai dari output aktual (review agent; bukan human acceptance owner). Juga dicatat: primer vs repair, token, latency, kesesuaian panjang, klarifikasi yang perlu/tidak.
- **Q01/Q07:** observer `completed` < 2000 token; label PRICE_AXIS ≤ 4 dan TIME_AXIS ≤ 4 (instruksi prompt — dicatat; pelampauan bukan stop kecuali menyebabkan kegagalan mekanis); must lama real-qualitative-v1 tetap YES; token dan latency dibandingkan baseline Q01 1768 token / 15.8 s, Q07 1573 token / 14.6 s (satu sampel per kasus — bukan bukti umum).
