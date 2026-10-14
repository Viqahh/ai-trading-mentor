# Roadmap
Version 0.1 · Kerjakan satu fase per permintaan implementasi.
Estimasi planning: 14–22 hari kerja solo untuk MVP TA0–TA3 jika source/infrastruktur tersedia, 5–9 hari tambahan untuk host integration dan pilot. Ini rentang, bukan janji; akses host, review materi dan bug vision dapat memperpanjangnya. Jangan menyamakan dengan target minggu supervisor yang belum diberikan.

## TA0 — Audit, decisions, phase specification (1–2 hari)
Input: planning pack, screenshot, repo/export host bila tersedia.
Tasks:
- Audit README/AGENTS/package scripts/auth/chart data/state/persistence existing.
- Tentukan embedded module atau isolated local prototype tanpa membuat platform baru.
- Catat connector yang tersedia: data OHLC, screenshot-only widget, atau tidak ada.
- Verify model access, SDK/image/schema support, pricing/data terms; paid smoke hanya dalam budget yang tersedia.
- Buat docs/phases/TA1.md: files, schema, tasks, tests dan excluded scope.
- Jika host belum tersedia, gunakan prototype path yang sudah dipilih; tandai integration unknown.
Deliverables: DECISIONS update, integration inventory, TA1 spec, status.
Gate: TA1 dapat diimplementasikan tanpa menebak sumber chart/ownership. Tidak membangun fitur aplikasi pada prompt awal TA0.

## TA1 — Text mentor + Custom Rules + reliable history (4–6 hari)
Dependencies: TA0.
Tasks:
- Runtime contracts dan state machine pure.
- Panel berdasarkan Figma; modes QUESTION/GUIDE/CHECK_ANALYSIS/PRACTICE. Explain Chart meminta context sampai TA2.
- Drawer config defaults, Save/Reset/Cancel, versioned preferences.
- Session/ownership/persistence/history dan atomic turn IDs.
- 20 materi draft; review approved subset sebelum disebut curated tutor.
- GeminiProvider text, scope handling, structured validation, bounded calls, logs/quota.
- Minimum relevant seed evals, state tests dan browser flow.
Gate: refresh history/preferences bekerja; guide satu pertanyaan; custom instructions tidak override product rules; invalid draft tidak ditampilkan.
Tidak termasuk image, live data, compare, adaptive profile atau lesson hub.

## TA2 — One historical chart + grounded tutoring (4–6 hari)
Dependencies: TA1.
Tasks:
- ContextAdapter baseline, reviewed OHLC fixture, satu chart historis.
- Source/timestamp/timezone/closed-candle contract, evidence IDs.
- Guide/check/explain memakai snapshot immutable.
- Server-validated annotation anchors; no fake indicators.
- UI mismatch/absent context dan numerical provenance tests.
Gate: candle close vs wick dijelaskan benar pada fixtures; text-only dan historical tidak dilabel live; context immutable across turns.
Tidak termasuk real feed, open tab integration, pin atau compare. Figma tab lain dapat dinonaktifkan dengan alasan sampai TA4.

## TA3 — Uploaded chart + two-stage analysis (4–6 hari)
Dependencies: TA2.
Tasks:
- Secure upload, preview/remove/send, lifecycle/deletion.
- Observer extraction → tutor, bukan output observer langsung.
- Null/uncertainty, one clarification, conflict user metadata vs image.
- Exact image prices ditahan sampai confirmed/verified; source tetap image.
- Apply teaching preferences pada tutor output, bukan memaksa observer membaca bukti tertentu.
- Fixtures clear/blurred/cropped/not-chart/injection dan provider eval.
Gate: UI jujur saat label tidak terbaca; numbers tidak difabrikasi; tutor behavior konsisten; upload/access tests selesai.
**MVP pembelajaran siap di sini**, setelah mini-UAT dan gates PRD pada mode yang tersedia.

## TA4 — Host adapter + multi-chart/pin/compare (3–5 hari setelah akses host)
Dependencies: TA3 + source/session/chart feed host.
Tasks:
- Adapter host, tab lifecycle dan provenance, tanpa membangun market data vendor baru.
- Snapshot frozen ketika Send, immediate active chip, chart-change event.
- Pin reference saja; compare tepat dua chart dengan output terpisah.
- In-flight race, guide pause/restart, annotations not on wrong chart.
Gate: rapid BTC→ETH switching dan delayed response tidak mencampur labels/evidence.
Jika host hanya widget screenshot: label image source; jangan memakai PLATFORM_DATA tanpa normalized authoritative data. Re-scope connector di DECISIONS, bukan mengarang data.
TA4 tidak menghalangi MVP TA3; integrasi asli tetap belum selesai sampai gate ini lulus.

## TA5 — Pilot and hardening (2–4 hari)
Spec standalone: [phases/TA5.md](phases/TA5.md) — PROPOSED (14 Okt 2026); TA4 ditunda sampai host dan sumber chart tersedia.
Dependencies: TA4 untuk pilot integrated, atau TA3 untuk standalone learning MVP pilot.
Tasks:
- Minimum 3 usability testers, responsive/accessibility checks.
- Full relevant eval set + ≥10 holdout; critical cases 5 repeat runs.
- Benchmark latency/cost; adjust budget berdasarkan data.
- Remove nonworking controls/fixture-live labels, close critical defects.
- Release notes, known limits, setup/runbook dan reproducible checks.
Gate: criteria PRD, no critical findings on examined set, feature status jujur.
Tidak menjadikan P&L/profit sebagai KPI tutor.

## TA6+ — Optional expansions
Terpisah dan baru dibuat spec setelah kebutuhan nyata:
- Approved larger knowledge base/vector retrieval.
- Learning focus history dengan evidence, user correction dan reset; tanpa skill percentage.
- Structured trade review berdasarkan entry/exit/reasoning input, tidak eksekusi.
- VSignal explanation adapter yang membaca authoritative output.
- Live context jika host menyediakannya; bukan membuat new live signal engine.
- Voice/fine-tuning jika dibenarkan evaluator dan budget.
Tidak ada pekerjaan TA6 otomatis ketika TA5 selesai.

## Definition of Done setiap fase
Relevant tests dan checks repo pass; manual behavior diverifikasi; documentation/status sesuai kode; no future feature claims; known limitations ditulis. Commit/branch/PR mengikuti request dan workflow repo. Jangan auto merge/deploy.
Jika check tidak dapat dijalankan, tulis reason dan jangan mark passed. Satu phase summary cukup: changes, files, checks, risks, next gate.
