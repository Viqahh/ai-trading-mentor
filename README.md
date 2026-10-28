# AI Trading Mentor
Bahasa Indonesia · status aktif 20 Oktober 2026

MVP pembelajaran mencakup mentor teks, Custom Rules, Guide/Check/latihan, chart historis terstruktur dan upload gambar. M1 keamanan/biaya, M2 akun dan M3 UI telah dirilis ke Preview privat; M2/M3 CLOSED. PR [#1](https://github.com/Viqahh/ai-trading-mentor/pull/1) sudah merged ke default branch `feat/ta1-text-mentor` pada `35ae6d8`. CI source PR terakhir [39357682211](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39357682211) PASS: unit 487, DB 99, E2E 62, build/trace/audit secret.

**Production privat untuk akun owner sudah terpasang dan masih fase smoke.** Preview tetap terpisah. Teks, chart historis dan upload telah berjalan pada Production; penerimaan kualitas harus dibedakan menurut versi prompt. Guide pemula terbaru dan layout HP sudah ditinjau. Sisa smoke USD saat ini tidak cukup untuk analisis gambar baru; hosted kill-switch drill dan coverage chart/gambar versi terbaru belum lengkap. [Status kesiapan dan gap aktual](docs/reviews/PRODUCTION-READINESS-20261022.md), [STATUS](docs/STATUS.md), [WORK-NEXT](docs/WORK-NEXT.md). Signup tidak dibuka oleh audit atau merge.

Nama produk yang terlihat pengguna: **A/URUM TRADE** (keputusan owner, D-92). Identifier teknis (repo, project, domain, tabel, scope, env, prompt) tetap memakai nama kerja AI Trading Mentor. Produk mengajar reasoning trading, bukan signal/eksekusi broker. VSignal dan VMax tetap proyek terpisah.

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
Private: https://github.com/Viqahh/ai-trading-mentor · default branch `feat/ta1-text-mentor`. PR chart Preview sudah merged; rilis saat ini tetap Preview privat. Status gate: [STATUS](docs/STATUS.md).

## Urutan kerja saat ini
[WORK-NEXT](docs/WORK-NEXT.md) dan [PRODUCTION-MVP](docs/phases/PRODUCTION-MVP.md): persiapan rilis Production terbatas. Jangan mengulang fondasi TA1–TA3, gate CI/UAT yang telah selesai atau evaluasi live tanpa kebutuhan/approval baru. Catatan fase lama merekam kondisi pada tanggalnya.

## Menjalankan prototype lokal
`npm ci`; pastikan Docker/Supabase mentor hidup (`npm run db:start` bila perlu); terapkan migration pending dengan `npx supabase migration up --local`. Tidak melakukan db:reset rutin pada data existing. Setup baru/akun dev mengikuti scripts/dev-setup.ts dan .env.example; jangan overwrite key yang sudah ada.
`MENTOR_TEST_PROVIDER=1 OPENAI_API_KEY= MENTOR_FALLBACK_ENABLED=false npm run dev`; buka http://127.0.0.1:3000, login dev lokal. Banner TEST PROVIDER wajib terlihat. Muat chart historis → Explain Chart / Guide / Check; snapshot dan source tetap pada pesan/refresh. Provider tiruan bukan AI nyata. Tanpa test flag dan API key, text mentor menghasilkan PROVIDER_UNCONFIGURED.
Chart memakai 16 candle WETH/USDC historis Chainticks/Uniswap V2 (execution ratio, bukan spot/live), reviewed agent untuk local development. Display historis tersedia untuk development dan akun yang diizinkan di Preview privat; Production dan chart ke provider nyata tetap diblokir. Penerimaan pilot/D-68 bukan izin chart historis ke model. Source/raw/provenance/license pada fixtures/ta2; TradingView notice pada THIRD_PARTY_NOTICES.md.
Checks: npm run lint, npm run typecheck, npm test, npm run build, npm run test:db, npm run test:e2e. UI isolated actual components/API mock: `npm run test:ta2-ui` (Playwright Chromium terpasang; optional CHROMIUM_EXECUTABLE path). `npm run eval:ta1` dan `npm run eval:ta2` default dry-run. TA2 live mode ditolak sampai workflow chart disetujui; jangan menggunakan approval sintetis TA1 untuk chart.

## Guide pada provider tiruan (D-49)
Guide Me memulai demo tetap lima pertanyaan berbeda (wick/close, invalidation, ketidakpastian, bukti tambahan, risiko). Setelah lima jawaban, kartu aktif hilang dan ringkasan demo tampil. Keluar menghentikan panduan kapan saja; user tidak perlu marker internal. Feedback berlabel simulasi, bukan penilaian pemahaman. Ini bukan kurikulum curated atau perilaku Gemini yang sudah dievaluasi. Pertanyaan berulang hanya tersedia lewat `[repeat-question]` untuk regression test; tidak dipakai pada preview default. Batas lima hanya untuk demo, bukan batas Guide model nyata.
