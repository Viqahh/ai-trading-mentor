# TA5 — Pilot mentor standalone (PROPOSED)
Updated: 14 Oktober 2026 · **Status: PROPOSED — belum disetujui, belum ada kode, approval, budget atau API.** Dibuat setelah penutupan TA3 (STATUS 14 Okt). Otoritas: PRD, ROADMAP TA5, SECURITY-AND-OPERATIONS (Retention), DECISIONS D-61.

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
