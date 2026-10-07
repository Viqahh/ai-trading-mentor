# WORK-NEXT — TA2 verification, tanpa mengulang implementasi
Updated: 7 Oktober 2026 · D-46

## 1. Yang selesai
TA2 runtime/source dan fixture reviewed tersedia pada branch feat/ta1-text-mentor. Unit130/SQL18, UI11 Chromium actual/API mock, lint/typecheck/build dan dry-runs PASS. Default model/cap/fallback, approval/ledger tetap; chart provider nyata diblokir. Fixture development production blocked. Jangan ulang scaffold, sumber/research/review fixture, atau TA1 UAT hanya karena sesi baru.

## 2. Verifikasi full stack di Mac — SELESAI (D-45)
Migration 20261006000001 diterapkan ke local tanpa reset. test:db 29/29 dan test:e2e 19/19 PASS (dua run) setelah fix filter jsonb `history()` dan dua sinkronisasi e2e. Gate engineering TA2 PASS. Jangan ulang tanpa perubahan kode; detail di STATUS/DECISIONS D-45.

## 3. Regresi UI D-46 di Mac, lalu satu smoke text
**Selesai 7 Okt (Mac):** e2e 19/19 PASS (3 dari 4 run penuh; 1 flake timeout tidak terreproduksi). Preflight READY. Smoke live E01 dijalankan sekali: 1 call → HTTP 503 high demand gemini-3.5-flash, tanpa output/repair/fallback/rerun. Ledger 65/86, sisa 21. Jangan menjalankan ulang langkah ini otomatis; smoke berikutnya perlu instruksi owner. Detail di STATUS.

Loading snapshot kini mengunci tombol/context/mode/retry serta Enter/direct submit, dengan draft tetap. UI mock11, lint/typecheck/unit130/build PASS di Work. E2e historical yang sama ditambah delayed GET regression; suite full-stack19 belum diulang untuk D-46. D-45 PASS bukan hasil run guard baru.

Di ~/ai-trading-mentor: cek working tree, jangan menimpa perubahan owner; sync --ff-only jika bersih. Stack Supabase mentor yang existing tetap; tidak ada migration baru/reset. Pastikan server mentor tidak mengunci .next pada runner; jangan menghentikan VSignal/proses lain.
```bash
git status --short
git pull --ff-only origin feat/ta1-text-mentor
npm run test:e2e
```
Jika failure, fix minimal dan checks terdampak terlebih dahulu. Bila PASS, lanjut preflight satu smoke text sintetis (approval existing86 total, ledger64, remaining22):
```bash
EVAL_CASES=E01 EVAL_MAX_CALLS=2 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1:preflight
```
Work preflight hanya kurang GEMINI_API_KEY; key existing di Mac/.env.local tetap server-only. Jalankan live hanya jika preflight READY, sekali saja:
```bash
EVAL_MODE=live EVAL_CASES=E01 EVAL_MAX_CALLS=2 MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_RPM=5 npm run eval:ta1
```
E01 adalah critical5 repeats, tetapi reservasi2 call dan batas2 hanya mengizinkan repeat pertama (primary + optional repair). Report boleh INCOMPLETE karena 4 repeat lain belum dijalankan; nilai smoke dari output tahap pertama, jangan menandai gate PASS. Tidak ada fallback/rerun/full eval otomatis. Default .env/config, approval dan cap tidak ditulis ulang; override hanya proses. Catat model/error/output/usage/call aktual dan ledger, update STATUS, commit/push tanpa force. Max budget yang tersisa setelah smoke adalah 22 dikurangi call aktual (0/1/2), bukan 22 tetap.

## 4. Preview setelah verifikasi
```bash
MENTOR_TEST_PROVIDER=1 GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false npm run dev
```
Login akun dev lokal dari .env.example. Pastikan banner TEST PROVIDER tampil. Muat chart historis → Explain Chart → Guide Me → answer → refresh/lihat snapshot → coba tanpa chart → Pulihkan chart panduan atau Keluar. Ini mentor tiruan; belum kualitas Gemini. Upload/Pin/Compare tetap unavailable. Jangan db:reset rutin; history existing dipertahankan.

## 5. Kualitas AI sesudah engineering
Prompt ta2-p1/schema2 belum live evaluated. Approval TA1 hanya sintetis, ledger tetap64/86/sisa22; reset kuota provider tidak menambah budget owner. Chart eval memerlukan keputusan terpisah soal terms/account tier/max cost/max call, runner live terkontrol dan human review. eval:ta2 saat ini hanya dry-run E17–E20 dan menolak live. Full worst-case text86 + chart40 =126 call, di luar budget tersisa22; persetujuan angka baru diperlukan sebelum full run. Smoke tidak mengganti 5-repeat eval. Kasus text kritis yang terdampak prompt baru juga perlu diuji. Jangan campur output p2/p3 dengan ta2-p1 untuk menutup gate. Fallback tetap false, TA3 menunggu instruksi terpisah.
