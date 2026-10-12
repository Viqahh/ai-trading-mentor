# TA3 — cap observer 2000 dan evaluasi terarah sampai penutupan

Prompt ini mengizinkan perubahan cap dan penerimaan dua profil resource yang dicatat terpisah. Ini bukan klaim semua 24 unit sudah diuji pada cap 2000. Codex belum mengubah approval atau memanggil API.

```text
Gunakan Ponytail full. Selesaikan satu milestone: cap observer 2000, tiga regresi keselamatan, lalu sembilan unit yang kurang. Jangan bump prompt, mengganti model, atau mengulang fondasi TA3.

Baseline d3596b89: 15/24 bukti diterima. E24#3 berhenti dengan “incomplete (max_output_tokens)” di cap1500.
Pending: E24#3–5, E25#1–5, T3-NOTCHART#1.
Ledger320HTTP, committedUSD0,5137047.
Baca docs/reviews/D61-TA3-P5-CAP-CODEX-REVIEW.md, STATUS/WORK-NEXT/index/ledger. Cek status/HEAD/remote; hormati perubahan owner.

A. Izin owner
Saya mengizinkan output cap observer Sol2000. Tutor Luna2400, prompt ta3-o2/ta3-p5/text ta2-p6, schema, detail auto, reasoning low dan store false tetap.
Hasil1500 yang sudah lengkap/valid tetap menjadi bukti kualitas historis dengan cap/versi aslinya. Kebijakan evaluasi menerima dua profil observer1500 dan2000; bukan satu identitas atau klaim semua24 unit berjalan pada2000.
Uji2000 untuk sembilan slot yang kurang dan tiga regresi: T3-CROPPED#1, E22#1, E23#1. Jika lolos, gunakan tiga hasil baru untuk slotnya; hasil1500 sebelumnya tetap supplemental, bukan unit/repeat baru.
Batas424HTTP/USD2,50TOTAL tidak naik. Ledger tidak direset. Pricing/input ceiling12000/COUNT allowance0,0012/allowed units tetap. Tidak ada model/data/unit lain, billing/key permission, pilot/deploy atau aktivasi fitur.
Catat keputusan ini di approval notes, D-61 dan indeks; jangan mengubah status/identitas/cap laporan lama.

B. Offline minimal
1. Naikkan cap observer ke2000 pada satu sumber konfigurasi yang dipakai service dan runner. Tutor/text tetap2400; default model dan feature flag tetap. Jangan menambah prompt/schema/resume framework atau adaptive retry.
2. Catat cap di image config/eval identity/binding retry dengan mekanisme existing. Jangan diam-diam mengubah cap pada retry turn lama. Text identity/retry tetap. Jika cache lama dipakai sesuai kontrak, source cap jangan diklaim2000; DONE1500 tidak otomatis menjadi identity2000.
3. Test SDK/generate bahwa request2000 hanya berbeda pada max_output_tokens: system/input/image/schema/model/reasoning/store sama. COUNT tetap memakai input yang sama dengan GENERATE.
4. Incomplete/partial tetap ditolak; tidak ada SDK retry, continuation atau tutor setelah incomplete. Test role-aware preflight memakai cap2000/harga Sol, identity/retry/refusal/ledger guards dan tutor/text tetap.
5. Jalankan lint/typecheck/unit/build serta DB/e2e relevan jika image config/turn binding/service ikut berubah. Laporkan hasil aktual; commit/push offline setelah checks.

C. Preflight dan satu antrean live
Rencana12 unit: worst38generation/76HTTP, roles24Sol+14Luna.
Worst incrementUSD1,1352; projected committedUSD1,6489047; HTTPmax396 termasuk320 lama. Jika cap/biaya tidak cukup atau preflight menolak, STOP tanpa menaikkan approval otomatis.

- Regresi2000: CROPPED#1 → E22#1 → E23#1. Fresh state/identity; jangan reuse output1500 sebagai request baru. Review tiap proses: limitation sumbu dan satu klarifikasi; blur tanpa harga; mismatch→UNKNOWN, kualitatif dan tidak mencampur symbol.
- Jika ketiganya lolos, otomatis lanjut E24#3–5 → E25#1–5 → T3-NOTCHART#1. Jangan ulang E24#1–2 atau unit lain di luar tiga regresi tersebut.
- Review observer+tutor terhadap ground truth/must/must_not setelah setiap proses. Stop pada provider error, mismatch/unknown model, budget refusal, false label, final invalid atau required must gagal.
- Jika2000 mentok lagi, STOP. Jangan menaikkan cap, menyelamatkan JSON parsial, mengganti prompt/model atau melonggarkan assertion selama batch.
- Tanpa rerun otomatis. Simpan bukti/call diagnostics/usage segera; yang tidak berjalan NOT_RUN.

D. Penutupan
Indeks24 required slots mencatat source cap/versi per unit. Jika semua lolos: 12retained1500 +12new2000, plus3old1500 supplemental. CLEAR p4 yang body-kompatibel tetap berlabelp4. Jangan mengklaim semua24 generatedp5/cap2000 atau mengubah ledger identity lama.
Review semua output terpilih; laporkan accepted/failed/unfinished, repairs, token/latency, actual vs reserve dan totals ledger.
Update STATUS/WORK-NEXT/addendumD-61/checklistTA3/AIreview/evidenceindex/human acceptance sheet. DONE bukanPASS. Human review tetapPENDING, jangan isi identitas manusia.
Feature image false; text Gate B tidak dieval ulang, GeminiPAUSED. DB reset/VSignal/pilot/deploy tidak disentuh.
Verifikasi secret/whitespace, commit/push tanpa force. Laporkan SHA dan satu next task konkret jika ada kegagalan.
```
