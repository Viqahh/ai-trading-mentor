# AI Trading Mentor — prototype lokal TA1/TA2
Version 0.2 · D-49 · Bahasa Indonesia

Source prototype TA1 dan chart historis TA2 tersedia. TA2 engineering gate PASS di Mac, termasuk guard loading D-46. Helper D-47 dan deduplikasi D-48 sudah diuji di Mac. Guide demo D-49 memakai lima pertanyaan berbeda dan selesai otomatis; full-stack D-49 menunggu run Mac. Kualitas model prompt baru NOT_RUN. Belum ada koneksi host atau deployment. Nama produk kerja: **AI Trading Mentor**; “AI Trading Assistant” merujuk produk yang sama. Identitas A/URUM pada screenshot adalah referensi visual, bukan keputusan nama perusahaan/produk.

## Dokumen baseline planning (historis)
1. Baca [PRD](docs/PRD.md): masalah, cakupan, acceptance criteria.
2. Baca [ROADMAP](docs/ROADMAP.md): kerjakan satu fase dan gate-nya.
3. Taruh seluruh isi folder ini di root repository target. Jangan membuat repository di dalam repository.
4. Jika repo sudah mempunyai AGENTS.md atau CLAUDE.md, gabungkan instruksi yang relevan; jangan menimpa aturan atau dokumentasi existing.
5. Gunakan [prompt awal](prompts/START-HERE.md). Prompt itu memulai TA0 audit dan spec TA1, bukan membangun semua fitur.
6. Setelah TA0, gunakan [template fase](prompts/PHASE-TEMPLATE.md).

## Peta dokumen
| File | Fungsi |
| --- | --- |
| docs/PRD.md | Sumber utama scope dan kebutuhan produk |
| docs/MENTOR-CONTRACT.md | Perilaku mentor, preferensi, flow belajar |
| docs/DATA-CONTRACTS.md | Konteks chart, sumber bukti, API, penyimpanan |
| docs/ARCHITECTURE.md | Modul aplikasi, provider, pipeline dan batas biaya |
| docs/UX-SPEC.md | Adaptasi desain Figma dan state UI |
| docs/KNOWLEDGE-AND-EVALS.md | Materi terkurasi dan pengukuran kualitas AI |
| docs/SECURITY-AND-OPERATIONS.md | Akses, file upload, logging, reliability |
| docs/ROADMAP.md | Fase, urutan kerja, estimasi dan gates |
| docs/DECISIONS.md | Keputusan, asumsi, pertanyaan integrasi |
| docs/STATUS.md | Status faktual dan handoff antarsesi |
| AGENTS.md / CLAUDE.md | Aturan kerja Codex dan Claude |
| evals/seed-cases.jsonl | 30 rancangan kasus awal; bukan hasil tes |

## Aturan perubahan
PRD menentukan apa yang dibangun. Spec fase menentukan pekerjaan saat ini. Kontrak menentukan invariants implementasi. Jika bertentangan, catat dan perbaiki dokumen; jangan memilih diam-diam. Instruksi langsung user tetap memiliki prioritas. Figma menentukan tampilan selama tidak bertentangan dengan kebutuhan fungsional.

Perubahan nama model, scope, penyimpanan, atau sumber chart dicatat di DECISIONS.md. Setelah fase, update STATUS.md dengan commit, pemeriksaan dan keterbatasan aktual. Jangan membuat Model Card atau mengklaim model telah dilatih: model prediktif sendiri belum ada.

## Repository
Private: https://github.com/Viqahh/ai-trading-mentor · branch kerja `feat/ta1-text-mentor` (juga default branch karena satu-satunya branch). Belum ada merge/deploy. Status gate: [STATUS](docs/STATUS.md).

## Urutan kerja saat ini
[WORK-NEXT](docs/WORK-NEXT.md): verifikasi provider demo D-49 di Mac dengan test:db/e2e, lalu preview Guide; smoke Gemini menunggu kuota dan instruksi terpisah; chart eval tetap terpisah. Jangan ulang scaffold/research fixture. [TA2 spec](docs/phases/TA2.md), [TA2-UAT](docs/TA2-UAT.md), [STATUS](docs/STATUS.md).

## Menjalankan prototype lokal
`npm ci`; pastikan Docker/Supabase mentor hidup (`npm run db:start` bila perlu); terapkan migration pending dengan `npx supabase migration up --local`. Tidak melakukan db:reset rutin pada data existing. Setup baru/akun dev mengikuti scripts/dev-setup.ts dan .env.example; jangan overwrite key yang sudah ada.
`MENTOR_TEST_PROVIDER=1 GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false npm run dev`; buka http://127.0.0.1:3000, login dev lokal. Banner TEST PROVIDER wajib terlihat. Muat chart historis → Explain Chart / Guide / Check; snapshot dan source tetap pada pesan/refresh. Provider tiruan bukan AI nyata. Tanpa test flag dan API key, text mentor menghasilkan PROVIDER_UNCONFIGURED.
Chart memakai 16 candle WETH/USDC historis Chainticks/Uniswap V2 (execution ratio, bukan spot/live), reviewed agent untuk local development. Production fixture dan provider chart nyata diblokir; approval chart/pilot/quality belum ada. Source/raw/provenance/license pada fixtures/ta2; TradingView notice pada THIRD_PARTY_NOTICES.md.
Checks: npm run lint, npm run typecheck, npm test, npm run build, npm run test:db, npm run test:e2e. UI isolated actual components/API mock: `npm run test:ta2-ui` (Playwright Chromium terpasang; optional CHROMIUM_EXECUTABLE path). `npm run eval:ta1` dan `npm run eval:ta2` default dry-run. TA2 live mode ditolak sampai workflow chart disetujui; jangan menggunakan approval sintetis TA1 untuk chart.

## Guide pada provider tiruan (D-49)
Guide Me memulai demo tetap lima pertanyaan berbeda (wick/close, invalidation, ketidakpastian, bukti tambahan, risiko). Setelah lima jawaban, kartu aktif hilang dan ringkasan demo tampil. Keluar menghentikan panduan kapan saja; user tidak perlu marker internal. Feedback berlabel simulasi, bukan penilaian pemahaman. Ini bukan kurikulum curated atau perilaku Gemini yang sudah dievaluasi. Pertanyaan berulang hanya tersedia lewat `[repeat-question]` untuk regression test; tidak dipakai pada preview default. Batas lima hanya untuk demo, bukan batas Guide model nyata.
