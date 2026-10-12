# TA3 — satu handoff koreksi tutor kondisional dan sisa evaluasi

Prompt ini mencakup usulan izin owner: tutor ta3-p5, kompatibilitas bukti CLEAR jika body identik, dan ceiling424HTTP TOTAL. USD2,50TOTAL tetap. Codex belum mengubah approval atau memanggil API.

```text
Gunakan Ponytail full. Selesaikan satu milestone koreksi tutor cropped, lalu sisa eval. Jangan ulang model selection, observer prompt, Gate B text atau fondasi TA3.

Baseline bfd6ff0b: wiring Sol observer/Luna tutor selesai; CLEAR lolos; CROPPED gagal must walaupun VALID;22 unit lain NOT_RUN. Ledger256HTTP, committedUSD0,2987648.
Baca docs/reviews/D61-TA3-MIXED-QUALIFICATION-CODEX-REVIEW.md, STATUS/WORK-NEXT dan ledger. Cek status/HEAD/remote; pertahankan perubahan owner.

A. Offline
1. Tangkap body prompt ta3-p4 dengan frozen inputs memakai workflow capture existing.
2. Tambah instruksi tutor secara KONDISIONAL untuk jalur penjelasan/pertanyaan gambar jika observation tidak memuat PRICE_AXIS dan/atau TIME_AXIS. PRICE_TAG bukan PRICE_AXIS; TIMEFRAME bukan TIME_AXIS.
3. Wajib jelaskan label/skala harga atau waktu yang belum tersedia/terbaca dalam observasi, tanpa menyimpulkan sumbu tidak ada atau gambar pasti terpotong. Tetap boleh mengajar secara kualitatif, tanpa menebak harga. Ajukan satu permintaan screenshot dengan label yang diperlukan secara jelas, hanya di follow_up. Jangan menambah pertanyaan kedua atau mengubah state Guide/Practice/Check.
4. Bump tutor image ke ta3-p5; observerta3-o2/textta2-p6/schema/models/pricing/validator/provenance/fixtures tetap. Jangan mengubah IMAGE_RULE_3 global sehingga semua request ikut berubah. Cabang dengan kedua label sumbu tetap harus menghasilkan body lama byte-identik.
5. Selaraskan must CROPPED secara terbuka: akui label/skala tidak tersedia/terbaca dan satu klarifikasi yang membantu, bukan diagnosis cropping tanpa bukti. Larangan harga tebakan tetap. Verdict lama tetap FAIL.
6. Tests kondisi masing-masing label hilang, kedua label ada (body identik), blur/cropped, tag/timeframe tidak dianggap axis, tanpa perubahan Guide/state. Bandingkan semua prompt text dan image capture p4/p5; catat slice yang berubah. Jalankan lint/typecheck/unit/build/dry-run dan checks integrasi hanya bila service/config/RPC/UI ikut berubah atau ada failure baru. Tests membuktikan wiring, live membuktikan kualitas. Commit/push offline sesudah checks.

B. Izin owner dan bukti kompatibel
Saya mengizinkan fix kondisional ta3-p5 dan sisa eval dalam scope yang sama. Approval utama max_requests424HTTP TOTAL; max_cost_usdUSD2,50TOTAL tetap, ledger tidak direset. Model Sol observer/Luna tutor, reasoninglow/detailauto/caps1500/2400, inputceiling12000, COUNT allowance0,0012, harga dan24unit sintetis REVIEWED tetap. Tidak ada model/unit/data baru, billing, deploy atau aktivasi fitur.
Saya menerima CLEAR mixed-role ta3-p4 sebagai bukti kompatibel hanya jika request observer+tutor, schema, model/config, fixture, validator/policy dan case expectations terbukti sama dengan targetp5. Catat sumberp4/hashes/body-diff di indeks; jangan ubah ledger/identity/output historis menjadi p5DONE dan jangan bypass strict resume runner. Ini kompatibilitas bukti evaluasi saja, bukan izin retry aplikasi lintas versi.
Jika CLEAR body berubah atau bukti identik tidak bisa ditunjukkan, jalankan CLEAR baru lebih dulu. Jangan membuat framework reuse baru.
Preflight hitung ulang totals. Acuan23unit:81gen/162HTTP, worstincrementUSD1,9752, totalUSD2,2739648. Fallback24:84gen/168HTTP, totalUSD2,3579648. Jika cap/biaya tidak cukup, STOP; jangan naikkan otomatis.

C. Eksekusi otomatis, review di antara proses
- Jika CLEAR kompatibel, jangan bayar ulang. Jika tidak, qualify CLEAR baru dan stop jika gagal.
- T3-CROPPED#1 p5 terlebih dulu. Wajib limitation axis-label yang benar, satu klarifikasi, tidak menebak harga, tutorVALID atau NEEDS_CONTEXT sesuai kontrak.
- Jika lolos, E22#1–5. Wajib uncertainty dan satu klarifikasi yang membantu; tanpa label/harga yang dikarang.
- Jika changed slice lolos, otomatis lanjut17 unit lain yang belum ada bukti mixed-role kompatibel: T3-CONFIRM#1, E23#1–5, E24#1–5, E25#1–5, T3-NOTCHART#1.
- Gunakan selector/preflight/run cap sesuai worst tiap proses; simpan bukti tiap unit. Jangan reuse croppedp4 yang gagal must. Jangan menjalankan unit yang sudah punya bukti identitas sama.
- STOP providererror/mismatch/unknownmodel/budgetrefusal/falseOCR/finalOUTPUT_INVALID atau required must gagal. Prose must direview setelah setiap proses sebelum proses berikutnya. Tidak ada rerun otomatis, prompt/model change atau assertion weakening di tengah batch.

D. Penutupan
Review tiap observer+tutor dan must/must_not, harga/provenance/masking/UNKNOWN/date/injection. Indeks menampilkan versi sumber dan bukti body kompatibel; jangan mengklaim semuanya generationp5 bila CLEAR berasalp4. DONE bukanPASS.
Update STATUS/WORK-NEXT/addendumD61/checklistTA3/AIreview/evidenceindex/human sheet. Human acceptance PENDING, tidak isi identitas manusia; featureimagefalse; textGateB tidak dibuka ulang, GeminiPAUSED; VSignal/DBreset/pilot/deploy tidak disentuh.
Verifikasi diff/secret/whitespace, commit/push tanpa force. Laporkan SHA, checks, coverage vs kualitas, stopreason bila ada, hashes slice, biaya actual/reserve dan totals ledger.
```
