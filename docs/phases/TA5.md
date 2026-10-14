# TA5 — Pilot mentor standalone (PROPOSED)
Updated: 14 Oktober 2026 · **DIARSIPKAN: pilot privat standalone selesai dengan known limits.** Scope/env off; ledger lokal = cloud 498 / USD0.988762. Fix TIMEFRAME (`quote-confirmed-meta-label-v2`) lulus regression offline tetapi **belum terverifikasi live** dan belum di-deploy. [Laporan pilot](../reviews/TA5-PILOT-REPORT.md) · [review eksternal fix](../reviews/TA5-TIMEFRAME-FIX-EXTERNAL-REVIEW.md).

## 1. Tujuan dan batas
Pilot **standalone** (mode belajar tanpa host chart): beberapa tester memakai mentor di Preview privat dengan OpenAI nyata, untuk mengukur kegunaan, kualitas jawaban, latency dan biaya pada pemakaian bebas. Pilot ini bukan rilis publik.

Di luar scope: TA4 (adapter host, multi-chart, pin/compare, market feed), integrasi VSignal, chart historis dengan AI nyata, Production, signup publik, fine-tuning, voice dan TA6. TA4 tetap ditunda sampai target host dan sumber chart tersedia.

## 2. Titik awal (fakta, 14 Okt 2026)
- **Preview:** Vercel `ai-trading-mentor-preview` (Hobby, sin1, SSO), Supabase `nsjyakdlrlmhcoliqddo` (ap-southeast-1), satu akun owner, signup mati. Scope `CLOUD-PREVIEW` disabled, env `MENTOR_PREVIEW_LIVE=off`.
- **Model:** observer Sol `ta3-o2` cap 2000; tutor Luna `ta3-p6` (gambar) / `ta2-p6` (teks) cap 2400; low, store false, tanpa fallback.
- **Ledger:** 400 HTTP / committed USD0.7775737 (measured USD0.5411737). Plafon utama 424 / USD2.50, sehingga sisa **24 HTTP**. HTTP adalah batas yang mengikat, bukan biaya.
- **Pengaman yang ada:** reservasi Postgres atomik sebelum setiap HTTP, COUNT resmi, model guard, owner-only permit, binding satu percakapan, gambar hanya `clear.png`, UI mengikuti `access()`, kill switch DB + env.
- **Bukti kualitas:** eval text 46 dan image 24 di-review AI (0 critical). **Human acceptance rubrik 46/24 masih PENDING.** UAT fungsional owner diterima (14 Okt).
- **Materi:** 20 lesson `lessons-0.1-draft`, semua berstatus draft (belum di-review manusia).

## 3. Keputusan owner yang dibutuhkan sebelum pilot (satu paket)
| # | Topik | Usulan default | Catatan |
|---|---|---|---|
| D1 | Tester | 3–5 tester undangan (minimum 3, sesuai ROADMAP), akun dibuat owner di dashboard; signup tetap mati | Tester bukan owner, jadi permit perlu allowlist user ID (bukan satu `MENTOR_PREVIEW_OWNER_ID`) |
| D2 | Batas per tester | Jatah gabungan per tester (mis. 30 HTTP / USD0.15) + batas harian; binding per percakapan dilepas, diganti batas per user | Mekanisme reservasi yang sama; scope per user di DB |
| D3 | Budget gabungan pilot | Plafon utama baru (mis. +200 HTTP / +USD1.50 di atas ledger aktual); kill switch global | Sisa plafon sekarang hanya 24 HTTP; pilot tidak bisa berjalan tanpa keputusan ini |
| D4 | Gambar selain clear.png | Opsi A: pilot teks + `clear.png` saja. Opsi B: gambar chart user dengan terms/retention (D5) dan quality check gambar nyata (§5) | B butuh keputusan terpisah; permit saat ini menolak hash lain |
| D5 | Terms/retention | Baseline SECURITY-AND-OPERATIONS: draft 24 jam, gambar terkirim 30 hari, log 30 hari; teks persetujuan tester sebelum upload; tidak menjanjikan "tidak dipakai training" tanpa dasar terms provider | Cleanup gambar di cloud belum terjadwal (`cleanup:attachments` manual); perlu jadwal sebelum B |
| D6 | Materi | Owner/reviewer manusia me-review 20 lesson draft (status approved per lesson) sebelum tester melihat jawaban berbasis materi | Tanpa review, jawaban tetap ditandai "penjelasan umum" |

## 4. Batas penggunaan dan budget (usulan)
- **Reservasi worst-case per attempt** (dari approval):
  - teks USD0.0072 / 4 HTTP;
  - gambar USD0.094 / 6 HTTP;
  - konfirmasi USD0.0072 / 4 HTTP.
- **Biaya committed aktual:**
  - teks ≈ USD0.0015 / 2 HTTP;
  - gambar ≈ USD0.0185 / 6 HTTP (dengan satu repair);
  - konfirmasi ≈ USD0.0016 / 2 HTTP.
- **Contoh D3:** 5 tester × 30 HTTP = 150 HTTP, kira-kira 60–70 pertanyaan teks atau campuran dengan ±10 gambar; committed jauh di bawah USD1.50.
- **Pemantauan:** saldo ditampilkan per tester (sudah ada di UI); ekspor + rekonsiliasi ledger di akhir pilot dan setiap kali scope dimatikan.

## 5. Quality checks yang masih diperlukan
1. **Human acceptance** rubrik text 46 dan image 24 oleh reviewer manusia (lembar yang ada). Tidak butuh API baru. Syarat pilot.
2. **Holdout ≥10** pertanyaan baru (ROADMAP TA5), plus 5× repeat untuk kasus kritis yang berubah sejak eval (`ta3-p6` ref pendek). Approval terpisah, dalam budget D3.
3. **Temuan trial yang perlu dicek:**
   - turn konfirmasi label SYMBOL menyebut "WETH/USDC" tanpa mengutip ref label;
   - turn gambar smoke lolos lewat repair.
   - Tambahkan ke holdout: kutipan ref untuk label SYMBOL/TIMEFRAME yang dikonfirmasi, dan tingkat repair per alur.
4. **Bila D4 = B:** set gambar chart nyata berizin (blur, crop, mobile screenshot, multi-panel, dark mode) dengan ground truth, dievaluasi sebelum tester boleh upload. Observer tetap fail-closed pada angka yang tidak tergambar.
5. Usability: ≥3 tester, responsive/accessibility (390×844, 1024×768, zoom 200%, keyboard), catatan per tester.

## 6. Latency (terukur di Preview, satu sampel per alur)
- teks 4.1–6.6 s;
- konfirmasi label 4.4–5.6 s (gagal 11.7 s, primary + repair);
- gambar ≈ 34.5 s total (observer 11.9 s + tutor 9.6 s + repair 13.0 s), di atas target PRD p95 image ≤30 s.

Pilot mengukur p50/p95 per alur dari `provider_calls`. Usulan: tidak mengubah model/prompt untuk latency di TA5; laporkan dulu, lalu putuskan.

## 7. Engineering minimum (setelah keputusan)
- Permit preview untuk allowlist tester + scope per user (reservasi dan rekonsiliasi yang sama). Pesan dan UI tanpa nama unit.
- Jadwal cleanup attachment cloud (bila D4 = B) dan halaman persetujuan tester (D5).
- Release notes, known limits, runbook pilot, checks yang dapat direproduksi.
- Checks: unit/DB/e2e + bukti bundle Vercel (pola check-trace) + fetch-mock untuk semua jalur; API nyata hanya dalam budget D3.

## 8. Gate
- Kriteria PRD terpenuhi pada set yang diperiksa, tanpa temuan critical.
- Human acceptance tercatat oleh manusia.
- Status fitur jujur di UI; P&L/profit bukan KPI.
- Tidak ada Production otomatis. Tidak ada TA6 otomatis.

## 9. Keputusan owner 14 Okt 2026 dan persiapan offline (hasil aktual)
**Keputusan:**
- Gambar opsi A (teks + clear.png).
- 3 tester undangan, signup mati, satu percakapan per tester, maks 30 HTTP dan USD0.15 per tester.
- Budget gabungan quality checks + pilot +200 HTTP / +USD1.50 dari 400 / USD0.7775737 → total 600 / USD2.2775737 (plafon biaya utama USD2.50). Ledger tidak direset.
- Retensi baseline. Materi tetap draft.

**Call plan final (worst-case; COUNT 1 per generation):**

| Bagian | Unit | Call | HTTP | USD |
|---|---|---|---|---|
| Holdout teks (`EVAL_SET=holdout`, ta2-p6) | H01–H10 ×1 | 20 Luna | 40 | 0.0720 |
| Critical repeat ta3-p6, clear.png (`EVAL_SET=ta5`) | T5-CONFIRM ×5 | 25 (Sol 10 + Luna 15) | 50 | 0.5060 |
| Temuan trial: kutipan ref SYMBOL | T5-SYMBOL ×1 | 5 (Sol 2 + Luna 3) | 10 | 0.1012 |
| **Quality checks** | 16 unit | 50 | **100** | **0.6792** |
| Pilot 3 tester | 3 × 30 HTTP / USD0.15 | — | **90** | **0.4500** |
| **Total** | | | **190 ≤ 200** | **1.1292 ≤ 1.50** |

- Cadangan 10 HTTP / USD0.3708 tidak dialokasikan; tidak dipakai otomatis.
- Eval 46/24 tidak diulang. Preflight offline dicek: units, worst-case dan sisa approval cocok.
- Approval:
  - `evals/openai-approval.json`: quality, total 500 / USD1.4567737;
  - `evals/openai-approval-cloud-preview.json`: unit `PILOT-T1..T3-{TEXT,IMAGE,CONFIRM}#1`, total 600 / USD2.2775737.
- Quality checks berjalan lebih dulu (ledger file lokal), lalu `LEDGER_SYNC=import` ke cloud. Tidak pernah paralel dengan pilot.

**Kode dan DB:**
- Allowlist `MENTOR_PREVIEW_USERS` (env Preview, JSON user id → scope). JSON yang tidak valid berarti tidak ada live sama sekali.
- Scope per tester dengan `max_usd`, yang dicek atomik di `mentor_ai_reserve` (`SCOPE_COST`).
- Persetujuan per scope (`consented_at`) wajib sebelum call pertama; dicatat lewat `POST /api/mentor/live`.
- Satu percakapan per tester (binding scope).
- UI memperbarui izin dan sisa jatah setelah setiap kiriman dan saat turn selesai (`GET /api/mentor/live`). Tautan unduh clear.png (`/api/mentor/live/test-image`).
- Migration `20261014000002` (additive; diterapkan ke cloud): pg_cron `mentor-expire-attachments` tiap jam menit ke-17.
  - Verifikasi cloud: run 14 Okt 07:17:00 UTC `succeeded`.
  - Saat itu belum ada yang kedaluwarsa (draft `406b4f54` habis 14:17 UTC, `21b6e89c` 15 Okt 03:53; gambar terkirim `dc22767a` 12 Nov).
  - Efek kedaluwarsa diuji di `tests/db/attachments.test.ts`.
- `exportLedger` kini membaca semua halaman (sebelumnya dibatasi 1000 baris PostgREST).

**Akses:**
- Vercel Authentication tetap aktif. Tester masuk lewat **satu Shareable Link** (Hobby: satu link per akun, per deployment), lalu login Supabase.
- Signup mati; allowlist dicek server-side di setiap request.
- Pilot memakai satu deployment tetap. Redeploy berarti membuat link baru.

**Dokumen:**
- [panduan tester + ketentuan](../pilot/TA5-PILOT-GUIDE.md) (teks sama dengan app, diuji);
- [paket review manusia](../reviews/TA5-HUMAN-REVIEW-PACKAGE.md) (kosong, diisi manusia).

**Retensi log:**
- App tidak menyimpan log terpisah.
- Ledger budget (`mentor_ai_requests/usage`: unit, token, biaya, tanpa isi pesan) disimpan permanen sebagai bukti budget.
- `provider_calls` ikut percakapan (sampai dihapus).
- Log platform Vercel/Supabase mengikuti plan masing-masing; belum diverifikasi agent.

## 10. Checklist aktivasi (berurutan; live hanya setelah semua tercentang)
1. [x] Owner membuat 3 akun tester di Supabase Dashboard (Authentication → Add user → auto-confirm). Password dikirim ke tester lewat kanal aman, bukan chat ini. Owner memberi agent 3 user ID.
2. [x] Quality checks dijalankan (14 Okt): holdout 10/10; gambar run 1 berhenti di T5-CONFIRM#3 → perbaikan 29a0fc2 → run 2 T5-CONFIRM#3–#5 + T5-SYMBOL DONE. 66/100 HTTP, ledger 466 / USD0.9242521 (lokal = cloud). [Review AI](../reviews/TA5-QUALITY-CHECKS-AI-REVIEW.md).
   - Agent menjalankan: `EVAL_SET=holdout EVAL_MODE=live EVAL_MAX_CALLS=20 npm run eval:ta1`;
   - lalu: `EVAL_SET=ta5 EVAL_MODE=live EVAL_MAX_CALLS=30 MENTOR_OBSERVER_MODEL=gpt-6-sol npm run eval:ta3`.
   - Selesai dengan review AI, tanpa rerun otomatis.
3. [x] (acceptance owner via chat 14 Okt untuk ketiga paket; tanpa skor/paraf AI — [ringkasan](../reviews/TA5-ACCEPTANCE-SUMMARY.md)) Reviewer manusia mengisi [paket review](../reviews/TA5-HUMAN-REVIEW-PACKAGE.md) butir 1–3. Quality gate tercatat oleh manusia.
4. [x] Ledger diimpor (lokal = cloud = 466 / USD0.9242521). Scope `PILOT-T1..T3` dibuat di cloud (14 Okt): **disabled**, 30 HTTP / 15 generation / flow 30 / `max_usd` 0.15, `consented_at` null, 0 pemakaian. Belum ada user yang dipetakan; `MENTOR_PREVIEW_LIVE=off`.
5. [x] (14 Okt: allowlist 3 UUID → PILOT-T1..T3 urutan pembuatan akun, live on, deploy `dpl_9a3GHMbXQqvMrnudUQjbS7iLVpE9` = https://ai-trading-mentor-preview-phn9vu1cs-viqahhs-projects.vercel.app; Preview/READY/sin1/tanpa alias, 4 trace di log build, source = commit, 302 SSO; bukti trace-only: tester → consent wajib, owner/luar ditolak, tanpa OpenAI) Agent men-set env Preview `MENTOR_PREVIEW_USERS` dan `MENTOR_PREVIEW_LIVE=on`, deploy Preview, lalu memverifikasi target dan log build: trace turns, page, live dan test-image.
6. [ ] Owner membuat Shareable Link untuk deployment itu dan membagikannya ke tester.
7. [x] Scope PILOT-T1..T3 diaktifkan 14 Okt; ketiga tester menyetujui ketentuan (12:34–12:39 UTC) dan memakai teks, gambar dan konfirmasi. Tester menyetujui ketentuan di app.
8. [x] (14 Okt: [laporan pilot](../reviews/TA5-PILOT-REPORT.md)) **Penutupan:**
   - scope dan env off;
   - `LEDGER_SYNC=export` + rekonsiliasi;
   - laporan latency p50/p95 per alur dari `provider_calls` (sampel pilot; tidak mengubah model/prompt dari satu sampel);
   - review manusia atas output pilot.

## 11. Known limits pilot (14 Okt 2026)
- **SYMBOL (keputusan owner):** penjelasan simbol sesuai label terkonfirmasi, tetapi kutipan evidence label SYMBOL belum konsisten (trial `70fe700f`, T5-SYMBOL#1). Must historis tetap; bukan PASS.
- Konfirmasi label TIMEFRAME belum punya repeat khusus TA5 ([review Codex](../reviews/TA5-CODEX-INDEPENDENT-REVIEW.md) F4).
- Clear.png saja (opsi A); gambar lain tidak dikirim. Latency gambar ±20–35 s. Repair masih terjadi di jalur gambar. Materi draft.
- Akses Hobby: satu Shareable Link per akun dan per deployment; redeploy selama pilot berarti link baru.

## 12. Membuat akun tester (owner, ±5 menit)
1. Supabase Dashboard → project **AI-Trading-Mentor-Preview** (`nsjyakdlrlmhcoliqddo`) → **Authentication → Users → Add user → Create new user**.
2. Isi email tester dan password kuat, centang **Auto Confirm User**, lalu Create. Ulangi untuk 3 tester berbeda. Signup publik tetap mati.
3. Klik tiap user dan salin **User UID** (UUID). Kirim ketiga UUID ke agent beserta urutan T1/T2/T3; email tidak perlu.
4. Berikan email + password **langsung kepada masing-masing tester lewat kanal aman** (bukan chat ini, bukan grup).

## 13. Aktivasi oleh agent (setelah acceptance manusia + 3 UUID)
- Set env Preview `MENTOR_PREVIEW_USERS={"<uuid T1>":"PILOT-T1","<uuid T2>":"PILOT-T2","<uuid T3>":"PILOT-T3"}` dan `MENTOR_PREVIEW_LIVE=on` (Preview saja).
- Deploy Preview, lalu verifikasi:
  - target null / READY / sin1 / tanpa alias;
  - log build: trace turns, page, live, test-image;
  - source = commit;
  - 302 SSO;
  - bukti trace-only `access()` per tester (consent wajib).
- Owner membuat Shareable Link deployment itu. Agent mengaktifkan `PILOT-T1..T3`.
- Tiap tester login dan menyetujui ketentuan. Agent memeriksa `consented_at` dan saldo per scope.
- Production tidak di-deploy.

## 14. Arsip (14 Okt 2026)
- **Selesai:** quality checks (acceptance owner atas 3 paket); pilot 3 tester (10 turn, 9/10 lolos di attempt pertama); penutupan scope/env, ekspor dan rekonsiliasi.
- **Known limits:** SYMBOL citation belum konsisten; contoh H03 / win rate H06 belum lengkap; definisi wick perlu presisi (kurasi lesson); materi draft; clear.png saja (gambar nyata di luar scope); latency gambar ±18–22 s pada sampel kecil.
- **Fix TIMEFRAME v2:** offline, regression PASS (reproducer review eksternal + kasus lama), tidak di-deploy dan tanpa bukti live. Verifikasi live hanya bersama milestone berikutnya yang disetujui owner.
- Tidak ada pilot, API atau budget aktif. Sisa approval tidak dipakai otomatis.
