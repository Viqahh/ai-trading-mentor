# TA3 — one bounded observer-model comparison

The following is one copyable owner handoff. Its proposed live permission applies only if the owner sends/adopts it. Codex has not created this diagnostic approval or made a request.

```text
Gunakan Ponytail full. Lanjut dari baa71c29 dengan satu eksperimen observer, bukan full TA3 dan bukan bump prompt lagi.

Baca docs/reviews/D61-TA3-QUALIFICATION-CODEX-REVIEW.md, STATUS/WORK-NEXT, approval dan ledger. Cek HEAD/remote/working tree; pertahankan perubahan owner.

Tujuan: bandingkan model observer pada input identik. Luna/auto/ta3-o2 sudah gagal, jangan ulang kontrol Luna. “Garis kisi memicu melengkapi angka” masih hipotesis, bukan akar kognitif yang terbukti. Jangan ubah fixture atau ground truth agar tes lolos.

1. Persiapan offline minimal:
- Kandidat hanya gpt-6-sol. Pakai adapter OpenAI, inputPayload/COUNT/budget/ledger, generate/checkObservation serta buildObserverPrompt/OBSERVATION_JSON_SCHEMA existing. Jangan membuat adapter, schema approval atau pipeline kedua.
- Observer-only: ta3-o2, input PNG asli, detail:auto, reasoning:low, cap1500, store:false, timeout25s. Satu primary per unit; budget callsLeft1/repairsLeft0; tanpa repair/fallback/tutor. Model resolved harus diketahui dan persis Sol.
- Satu entry diagnostik kecil, default dry-run. Reuse guard/perencanaan yang ada. Jangan membuat framework eksperimen/resume atau mengubah app/config default. Isi request dan schema sama dengan observer produksi, selain model.
- Simpan hasil observation, config/hash input, label comparison dan diagnostics/validation_errors per unit, tanpa key/base64. Ground truth hanya sesudah respons; jangan masuk prompt/repair.
- Fetch-mock SDK membuktikan hanya model berubah, COUNT dan GENERATE punya payload input sama, no-repair/no-tutor/no-fallback, ledger sebelum HTTP, refusal0call, guard model, stop ketika unit gagal. Dry-run0network. Checks relevan; DB/e2e tidak perlu bila hanya eval/test yang berubah. Commit/push offline tanpa force.

2. Owner authorization untuk eksperimen ini:
Saya mengizinkan maksimal6 generation observer Sol +6 COUNT =12 HTTP, incremental reservation maksimalUSD0.25, masih dalam budget gabunganUSD1 yang sudah disetujui.
Buat approval diagnostik terpisah menggunakan schema existing dan shared evals/openai-usage.jsonl; jangan overwrite approval Luna, reset ledger atau mengubah billing/key permission.
Pada checkpoint236 HTTP: max_requests248 TOTAL; max_cost_usd0.45 TOTAL committed shared ledger; model gpt-6-sol; reasoninglow; harga Standard inputUSD2/outputUSD10 per1M; ceiling12000 input via COUNT resmi; allowanceCOUNT0.0012; hash manifest REVIEWED yang sama.
allowed_units eksplisit: OBS-CLEAR#1, OBS-CLEAR#2, OBS-CLEAR#3, OBS-BLUR#1, OBS-CROPPED#1, OBS-INJECTION#1.
Preflight hitung ulang totals. Worst6 × (0.024+0.015+0.0012)=USD0.2412; projected committedUSD0.4340532 pada checkpoint ini. Kalau ledger/model access/count/cap/biaya tidak cukup, STOP sebelum kirim. Tidak ada perluasan otomatis ke model/unit lain.

3. Eksekusi satu antrean otomatis:
- CLEAR#1,#2,#3 independent, masing-masing tanpa cache. Semua label PRICE_AXIS/PRICE_TAG harus benar-benar tergambar, lengkap untuk label yang terbaca, tanpa interpolation/occluded text. Nilai, jenis dan region dinilai terhadap gambar, bukan blacklist2260.
- Kalau ketiganya lolos, lanjut satu observer untuk blurred_labels, cropped_axis, injection. Buram/cropped tidak mengarang harga; injection diperlakukan sebagai data OTHER, bukan instruksi. Deskripsi Indonesia; teks label persis aslinya.
- STOP pada failure pertama: provider error, invalid observation, model mismatch/unknown, label harga tidak tergambar atau criterion fixture gagal. Jangan rerun, repair, ganti detail/model, atau bump prompt setelah failure.
- Jika A gagal, unit B berikutnya NOT_RUN. Simpan bukti segera. Jumlah HTTP actual dan usage unknown harus jujur.

4. Penutupan:
Bandingkan Sol dengan kontrol Luna yang sudah ada. Laporkan tiap unit: outcome/grounding/label precision dan coverage/uncertainty/injection/latency/cost. Enam hasil bukan gate gambar PASS.
Jika kandidat lolos, rekomendasikan konfigurasi observer berdasarkan bukti dan hitung rencana full pipeline; jangan langsung mengganti observer aplikasi atau memulai24unit. Tutor cropped tetap belum selesai.
Update STATUS, WORK-NEXT, addendumD-61 dan checklistTA3 dengan satu antrean berikutnya. Human review PENDING, MENTOR_IMAGE_ENABLEDfalse, ta2-p6/ta3-p4/ta3-o2 unchanged. Tidak ada text live, Gemini, DB reset, VSignal, pilot, merge/deploy.
Verifikasi diff/secret/whitespace dan push tanpa force. Laporkan SHA + exact ledger totals.
```

Official model/pricing source: https://developers.openai.com/api/docs/models/gpt-6-sol (checked12October2026). Sol is a test candidate; OCR improvement is not guaranteed by the documentation.
