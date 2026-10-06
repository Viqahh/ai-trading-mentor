# WORK-NEXT — TA2 verification, tanpa mengulang implementasi
Updated: 7 Oktober 2026 · D-44

## 1. Yang selesai
TA2 runtime/source dan fixture reviewed tersedia pada branch feat/ta1-text-mentor. Unit130/SQL18, UI6 Chromium actual/API mock, lint/typecheck/build dan dry-runs PASS. Default model/cap/fallback, approval/ledger tetap; chart provider nyata diblokir. Fixture development production blocked. Jangan ulang scaffold, sumber/research/review fixture, atau TA1 UAT hanya karena sesi baru.

## 2. Langkah berikutnya: verifikasi full stack di Mac
Dari ~/ai-trading-mentor, cek `git status --short` terlebih dahulu. Kalau ada perubahan owner, jangan reset/stash/overwrite diam-diam. Dengan working tree bersih:
```bash
git pull --ff-only origin feat/ta1-text-mentor
npm ci
```
Pastikan Docker Desktop/Supabase mentor hidup; `npm run db:start` hanya jika diperlukan. Jangan menghentikan Docker/VSignal atau server proyek lain. Terapkan migration additive ke **local**, tanpa reset:
```bash
npx supabase migration up --local
npm run test:db
npm run test:e2e
```
Kedua suite TA2 masih NOT_RUN di Work. Jika ada failure, catat log dan perbaiki akar masalah minimal, jalankan checks terdampak, lalu update STATUS/TA2 spec dan commit/push. Jika PASS, tutup gate engineering berdasarkan hasil aktual. Jangan menganggap mock UI atau historical TA1 PASS sebagai PASS stack TA2.

## 3. Preview setelah verifikasi
```bash
MENTOR_TEST_PROVIDER=1 GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false npm run dev
```
Login akun dev lokal dari .env.example. Pastikan banner TEST PROVIDER tampil. Muat chart historis → Explain Chart → Guide Me → answer → refresh/lihat snapshot → coba tanpa chart → Pulihkan chart panduan atau Keluar. Ini mentor tiruan; belum kualitas Gemini. Upload/Pin/Compare tetap unavailable. Jangan db:reset rutin; history existing dipertahankan.

## 4. Kualitas AI sesudah engineering
Prompt ta2-p1/schema2 belum live evaluated. Approval TA1 hanya sintetis, ledger tetap64/86/sisa22; reset kuota provider tidak menambah budget owner. Chart eval memerlukan keputusan terpisah soal terms/account tier/max cost/max call, runner live terkontrol dan human review. eval:ta2 saat ini hanya dry-run E17–E20 dan menolak live. Kasus text kritis yang terdampak prompt baru juga perlu diuji. Jangan campur output p2/p3 dengan ta2-p1 untuk menutup gate. Fallback tetap false, TA3 menunggu instruksi terpisah.
