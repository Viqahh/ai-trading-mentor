# AI Trading Mentor — planning pack
Version 0.1 · 3 Oktober 2026 · Bahasa Indonesia

Paket ini adalah baseline rencana untuk memulai implementasi. Belum ada aplikasi, koneksi host, evaluasi model, atau deployment yang dinyatakan selesai. Nama produk kerja: **AI Trading Mentor**; “AI Trading Assistant” merujuk produk yang sama. Identitas A/URUM pada screenshot adalah referensi visual, bukan keputusan nama perusahaan/produk.

## Mulai di sini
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
Lihat [WORK-NEXT](docs/WORK-NEXT.md): UAT tiruan TA1 → review spec TA2 → subset eval setelah quota → human review. Bukti dan gap UAT ada di [TA1-UAT](docs/TA1-UAT.md); [spec TA2](docs/phases/TA2.md) adalah persiapan saja, belum implementasi.

## Menjalankan prototype TA1 (lokal)
Prototype terisolasi; bukan website host dan tidak memakai data market. Lihat [TA1 spec](docs/phases/TA1.md) dan [STATUS](docs/STATUS.md) untuk status gate.
1. `npm install`
2. Jalankan Docker Desktop, lalu `npm run db:start` dan `npm run db:reset` (menulis `.env.local` dari Supabase lokal dan membuat dua akun dev dari `.env.example`).
3. Opsional: isi `GEMINI_API_KEY` di `.env.local`. Tanpa key, mentor menampilkan PROVIDER_UNCONFIGURED (tidak ada jawaban palsu). Jangan memakai paid API tanpa budget tertulis.
4. `npm run dev`, buka http://127.0.0.1:3000 dan masuk dengan `DEV_USER_A_EMAIL` / `DEV_USER_PASSWORD`.
Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run build`.
Gate B (eval AI): `npm run eval:ta1` (dry-run), `npm run eval:ta1:preflight`; live hanya dengan persetujuan tertulis owner — lihat [TA1 §9](docs/phases/TA1.md).
