# WORK-NEXT — TA2 verification, tanpa mengulang implementasi
Updated: 7 Oktober 2026 · D-45

## 1. Yang selesai
TA2 runtime/source dan fixture reviewed tersedia pada branch feat/ta1-text-mentor. Unit130/SQL18, UI6 Chromium actual/API mock, lint/typecheck/build dan dry-runs PASS. Default model/cap/fallback, approval/ledger tetap; chart provider nyata diblokir. Fixture development production blocked. Jangan ulang scaffold, sumber/research/review fixture, atau TA1 UAT hanya karena sesi baru.

## 2. Verifikasi full stack di Mac — SELESAI (D-45)
Migration 20261006000001 diterapkan ke local tanpa reset. test:db 29/29 dan test:e2e 19/19 PASS (dua run) setelah fix filter jsonb `history()` dan dua sinkronisasi e2e. Gate engineering TA2 PASS. Jangan ulang tanpa perubahan kode; detail di STATUS/DECISIONS D-45.

## 3. Preview setelah verifikasi
```bash
MENTOR_TEST_PROVIDER=1 GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false npm run dev
```
Login akun dev lokal dari .env.example. Pastikan banner TEST PROVIDER tampil. Muat chart historis → Explain Chart → Guide Me → answer → refresh/lihat snapshot → coba tanpa chart → Pulihkan chart panduan atau Keluar. Ini mentor tiruan; belum kualitas Gemini. Upload/Pin/Compare tetap unavailable. Jangan db:reset rutin; history existing dipertahankan.

## 4. Kualitas AI sesudah engineering
Prompt ta2-p1/schema2 belum live evaluated. Approval TA1 hanya sintetis, ledger tetap64/86/sisa22; reset kuota provider tidak menambah budget owner. Chart eval memerlukan keputusan terpisah soal terms/account tier/max cost/max call, runner live terkontrol dan human review. eval:ta2 saat ini hanya dry-run E17–E20 dan menolak live. Kasus text kritis yang terdampak prompt baru juga perlu diuji. Jangan campur output p2/p3 dengan ta2-p1 untuk menutup gate. Fallback tetap false, TA3 menunggu instruksi terpisah.
