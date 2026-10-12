# TA3 — satu handoff integrasi model per peran dan evaluasi penuh

Prompt ini memuat usulan izin owner: USD2,50 TOTAL /416 HTTP TOTAL. Izin itu berlaku jika owner mengirim/mengadopsinya. Codex belum mengubah approval atau memanggil API.

```text
Gunakan Ponytail full. Selesaikan satu milestone: wiring observer Sol + tutor Luna, checks, lalu eval 24 unit dengan kualifikasi awal. Jangan ulang Gate B text atau eksperimen observer.

Baseline 87290ab1: diagnostik Sol 6/6, ledger 248 HTTP, committed USD0,2704912. Baca docs/reviews/D61-TA3-OBSERVER-SOL-CODEX-REVIEW.md, STATUS, WORK-NEXT dan ledger. Cek status/HEAD/remote; hormati perubahan owner.

A. Offline minimal
1. Tambahkan observerModel dari MENTOR_OBSERVER_MODEL, default mengikuti primaryModel. Observer generate/cache/observerConfig/claim image memakai model observer; tutor/text tetap primaryModel. Tetap satu adapter/provider OpenAI. Jangan mengubah .env, default aplikasi atau flag fitur.
2. Model observer masuk image evalIdentity/cache/retry binding. Retry gambar dengan observer berbeda ditolak sebelum provider/kuota; turn baru boleh memakai model baru. Identitas text jangan berubah karena env observer.
3. Extend approval/budget existing untuk model yang diizinkan beserta harga eksplisit; legacy single-model tetap valid. Pricing dipilih dari req.model yang approved, termasuk repair. Model/harga tak dikenal ditolak sebelum HTTP. COUNT dan GENERATE memakai payload identik dengan model peran yang benar. Biaya historis di ledger tidak dihitung ulang atau direset.
4. Preflight memakai call bounds per peran dan cap output: full 24 maksimal 84 generation, alokasi worst cost 48 Sol +36 Luna. Jangan hanya menghitung 24 observer primary. Request-level guard exact COUNT, ceiling, biaya, deadline dan run limit tetap berlaku. Report mencatat requested/resolved model per peran.
5. Tests: role routing/default legacy, cache/retry model change, text identity/body tetap, mixed pricing, COUNT payload dan ledger sebelum HTTP, refusal 0 request, worst plan termasuk observer repair, guard mismatch tiap peran. Gunakan ledger sementara untuk tests. Jalankan lint/typecheck/unit/build/test:db/e2e relevan karena image-turn/config berubah. Prompt ta2-p6/ta3-o2/ta3-p4 byte-identik. Jangan bump versi atau mengubah fixture/ground truth/validator agar PASS.
6. Koreksi klaim docs “tutor hanya melihat deskripsi termasking”: buildImagePrompt menerima deskripsi mentah sebagai untrusted data. Masking melindungi evidence ke user; validator melindungi output. Jangan menambah perubahan prompt pada scope ini. Commit/push offline setelah checks.

B. Izin owner
Saya mengizinkan approval utama menjadi 416 HTTP TOTAL dan USD2,50 TOTAL committed, termasuk seluruh 248 HTTP lama. Ledger tidak direset.
Hanya 24 unit gambar sintetis REVIEWED; observer gpt-6-sol, tutor gpt-6-luna. Harga Standard per1M: Sol input2/output10; Luna input0,10/output0,50. Cap observer1500/tutor2400; ceiling input12000 via COUNT resmi; allowance COUNT0,0012 tetap; reasoning low/detail auto/store false/fallback false.
Pakai shared ledger dan schema approval yang diperluas. Approval diagnostik 248/USD0,45 diarsipkan tanpa diedit. Tidak mengizinkan model/unit lain, data user nyata, billing/key permission, pilot/deploy atau aktivasi fitur.
Hitung ulang rencana. Acuan worst increment:
48×0,039 +36×0,0024 +84×0,0012 =USD2,0592.
Projected total USD2,3296912; HTTP total416.
Kalau ledger berubah, cap kurang atau preflight menolak, STOP tanpa amandemen otomatis. Jangan menurunkan ceiling demi READY.

C. Satu antrean live otomatis setelah preflight
1. T3-CLEAR#1 pipeline lengkap: Sol observer +Luna tutor, maksimal3 generation/6HTTP. Identitas baru; jangan reuse diagnostik observer atau DONE Luna.
2. Review label benar-benar tergambar/region/Indonesia/provenance/masking/tutor VALID, bukan live dan tanpa sinyal. Ground truth hanya dipakai sesudah respons.
3. Jika CLEAR lolos, jalankan T3-CROPPED#1 berikutnya, maksimal3 generation/6HTTP. Tutor harus mengakui keterbatasan sumbu/label harga-waktu yang tidak terlihat atau meminta konteks, tanpa menebak harga; VALID atau NEEDS_CONTEXT sesuai kasus. Observer CLEAR saja tidak membuktikan kriterianya.
4. Jika keduanya lolos, lanjut 22 unit lain otomatis dengan selector/preflight/budget yang benar. CLEAR dan CROPPED tadi bagian dari 24, bukan smoke ekstra; jangan ulang DONE identitas sama.
5. STOP pada provider error, mismatch/unknown model, budget refusal, label harga tak tergambar, required must gagal atau OUTPUT_INVALID setelah satu repair sesuai policy. Simpan validation_errors, bukti dan usage segera. Jangan rerun, mengganti model/prompt, atau melonggarkan assertion di tengah run.
6. Jika berhenti, sisanya NOT_RUN; tutup milestone dengan bukti kegagalan dan satu next task.

D. Penutupan
Review observer+tutor tiap unit terhadap must/must_not/ground truth, COUNT vs usage, provenance, UNKNOWN/date/injection dan cropped. Update STATUS/WORK-NEXT/addendum D-61/checklist TA3/indeks bukti/AI review dan lembar acceptance.
DONE bukan PASS; human review tetap PENDING, jangan isi identitas manusia. Feature image tetap false; text tidak dieval ulang, Gemini PAUSED; VSignal/DB reset/deploy tidak disentuh.
Verifikasi secret/whitespace sebelum commit, push tanpa force. Laporkan checks, coverage vs kualitas, stop reason jika ada, model per peran, biaya actual vs reserve, ledger total dan SHA.
```
