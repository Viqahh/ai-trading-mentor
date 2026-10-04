# Prompt awal — TA0 saja
Copy block di bawah setelah seluruh planning pack dimasukkan ke root repo target. Jika file root existing, merge instruksi terlebih dahulu tanpa menimpa isinya.

```text
Mulai TA0 untuk AI Trading Mentor. Baca AGENTS.md, README.md,
docs/PRD.md, docs/STATUS.md, docs/ROADMAP.md dan docs/DECISIONS.md.

Audit repo existing: framework/scripts, auth, persistence, chart renderer,
data OHLC/visible range, source Figma, dan komponen yang bisa dipakai ulang.
Jangan membangun seluruh aplikasi atau mengubah website existing dulu.

Gunakan tujuan produk: guru trading, Custom Rules terstruktur, konteks
chart eksplisit. Tidak ada signal/execution, model predictive sendiri,
fine-tuning, vector DB atau adaptive cross-chat memory pada MVP.

Output TA0:
1. Update DECISIONS.md dengan fakta repo, asumsi dan blockers.
2. Buat docs/phases/TA1.md yang konkret: scope, touched files,
   runtime schemas/API/persistence, tasks, test commands dan acceptance.
3. Update STATUS.md dan daftar sumber/config yang masih dibutuhkan.
4. Beri ringkasan singkat dan next action untuk implementasi TA1.

Jika host/source belum tersedia, rencanakan isolated local prototype
sesuai ARCHITECTURE.md; jangan mengarang auth atau koneksi chart.
Verify model/SDK official docs; jangan hard-code detail diskusi lama.
Belum memakai paid API tanpa budget/account yang tersedia.
Fase ini hanya audit dan spec; jangan mengerjakan TA1–TA6.
Hemat token: focused reads, changes kecil, tanpa infra future.
```
