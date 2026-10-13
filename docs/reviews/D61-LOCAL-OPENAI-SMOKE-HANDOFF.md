# D-61 — smoke OpenAI lewat aplikasi lokal, lalu trial owner

Instruksi owner 13 Oktober 2026: Claude menjalankan smoke dengan AI nyata, memeriksa jawaban/output terlebih dahulu, lalu owner mencoba aplikasi. Kerjakan sebagai satu milestone sampai hasil konkret. Jangan berhenti pada mengganti env atau menjalankan runner eval saja.

## Checkpoint dan scope

Branch `feat/ta1-text-mentor`; checkpoint docs `2dff29d99c812a3b0eab668c5a44f7239130a706`; aplikasi terakhir `36d7d59`. Sinkronkan secara fast-forward dan hormati perubahan lebih baru. Baca AGENTS, STATUS, WORK-NEXT dan kontrak relevan.

Sudah selesai: engineering, eval text 46 slot, eval gambar 24 slot, review AI, perbaikan UI/guard dan retest owner Safari tiga poin. Jangan mengulang full suite eval 46/24. Human acceptance kualitas masih PENDING.

Target baru: browser → route turns → runTurn → database → OpenAI → validator → UI. Smoke runner in-memory tidak menggantikan smoke ini.

Ledger checkpoint: 368/424 HTTP, committed USD0.7104131/USD2.50. Baca ulang sebelum pekerjaan live; seluruh ledger append-only. Tidak mengganti model, prompt, schema, fixture, default produksi, billing, Docker atau VSignal; tidak reset DB, merge atau deploy.

## A. Selesaikan wiring lokal yang diperlukan secara offline

Temuan source:
- `service.ts` masih menolak provider nyata untuk turn gambar/chart melalui FEATURE_UNAVAILABLE.
- `getProvider()` mengembalikan adapter OpenAI langsung. Budget COUNT/ledger runner tidak otomatis melindungi pemakaian lewat app.

Perbaiki minimum agar izin smoke ini benar-benar dibatasi server-side. Reuse adapter, `budgetedProvider`, COUNT resmi, harga per model, ledger dan pipeline yang sudah ada. Jangan membuat provider/pipeline/approval framework baru. Scope izin hanya proses lokal non-production pada origin `http://127.0.0.1:3000`, akun dev owner dan conversation smoke/trial yang ditetapkan. Bind batas ke scope tersimpan; restart/hot reload tidak mereset jatah.

Pengecualian guard hanya gambar dalam scope tersebut. Guard chart historis dan perilaku default/production tetap berlaku. Request di luar scope ditolak sebelum provider/kuota; replay tidak mengirim HTTP. Jalur provider nyata text juga melewati budget. Pasang guard model diminta/aktual pada semua call, termasuk tutor dan repair; model null/mismatch menghentikan smoke, tanpa fallback.

Catat izin lokal sintetis dari instruksi owner ini di DECISIONS dan approval notes/allowed units menggunakan struktur existing. Jangan mengklaim approval OPENAI_EVAL lama sudah mencakup aktivasi app tanpa catatan scope baru.

Batas operasional tambahan, semuanya di dalam plafon existing 424 HTTP/USD2.50:
- Claude smoke: maksimal 7 generation/14 HTTP.
- Trial owner, hanya jika smoke diterima: maksimal 7 generation/14 HTTP.
- Total milestone maksimal 28 HTTP dan USD0.25 committed tambahan, termasuk allowance COUNT; plafon global tidak dinaikkan.
- Hitungan input resmi maksimal 12.000/request; allowance COUNT existing USD0.0012 bukan tarif resmi.
- Model dan tarif existing: observer Sol 2/10, tutor/text Luna 0.10/0.50 USD per juta token. Perhitungan konservatif tiga alur masing-masing: 2 Sol + 5 Luna + 7 COUNT = USD0.1084.
- Jika ledger baru tidak menyisakan ruang, jangan menambah approval atau menurunkan proteksi; laporkan kekurangan tepat.

Scope unit: APP-SMOKE-TEXT#1, APP-SMOKE-IMAGE#1, APP-SMOKE-CONFIRM#1; trial owner memakai APP-OWNER-TEXT#1, APP-OWNER-IMAGE#1, APP-OWNER-CONFIRM#1. Percakapan/scope Claude dan owner dipisah, budget tetap kumulatif. Gunakan hanya teks edukasi sintetis dan clear.png REVIEWED. Jangan membuka upload gambar pribadi/pilot dalam izin ini.

Regression offline: default/production tetap menolak aktivasi; scope asing/model asing ditolak; COUNT gagal tidak memicu GENERATE; batas smoke/trial bertahan restart; ledger sebelum HTTP; model guard sebelum repair; mock tetap offline. Tes integrasi route/service, cache, confirmation, retry/replay dan UI sesuai perubahan. Jalankan lint/typecheck/unit/build serta DB/e2e relevan sekali pada source final. Bug nyata diperbaiki minimal sebelum live; jangan melonggarkan assertion.

## B. Jalankan satu smoke aplikasi nyata, tiga alur berurutan

Gunakan proses server khusus loopback dan konfigurasi hanya proses:
- MENTOR_TEST_PROVIDER=0; OPENAI_API_KEY dari secret lokal yang sudah ada (jangan dicetak/disalin).
- MENTOR_PRIMARY_MODEL=gpt-6-luna; MENTOR_OBSERVER_MODEL=gpt-6-sol.
- MENTOR_MAX_OUTPUT_TOKENS=2400; cap observer existing 2000; reasoning low.
- MENTOR_FALLBACK_ENABLED=false; MENTOR_IMAGE_ENABLED=true hanya proses ini.
- MENTOR_APP_ORIGIN=http://127.0.0.1:3000.
- store=false, SDK retry none, budget/permit lokal aktif sebelum provider.
Jangan menyajikan mock sebagai AI nyata atau mengubah .env permanen. Conversation baru; jangan mencoba ulang turn mock lama.

Preflight offline harus membuktikan models/roles, hash fixture, scope, sisa request/biaya dan key configured tanpa menampilkan nilai. Setelah READY:
1. Text tanpa gambar: “Mengapa RSI oversold belum tentu berarti harga akan segera naik?” Luna; maksimum primary + satu repair.
2. Upload fixtures/ta3/clear.png lewat UI lalu “Jelaskan gambar ini.” Observer Sol → tutor Luna, shared budget/deadline/repair existing, maksimum tiga generation.
3. Dari observasi aktual, pilih label harga 2257.83, kirim pertanyaan edukasi tentang label itu. Jangan hardcode label_id. Observer cache 0 call; tutor Luna, maksimum dua generation. Refresh/replay sesudahnya 0 HTTP.

Periksa jawaban final dan tampilan setiap alur sebelum lanjut:
- Text menjelaskan momentum/tren dan ketidakpastian, tanpa sinyal pribadi.
- Gambar: label harga yang benar-benar tergambar, tidak mengarang 2260; bahasa Indonesia; bukan data live; harga belum dikonfirmasi tidak muncul dalam jawaban/evidence.
- Konfirmasi: 2257.83 dengan ref dan provenance user, status tetap setelah refresh; harga lain tidak disahkan.
- Model aktual sesuai role; envelope/schema VALID; tidak ada output mentah invalid atau jawaban TEST PROVIDER.
- Catatan call, COUNT/usage/ledger cocok; tidak mencatat key/base64.

Berhenti jika error provider, incomplete, model tidak diketahui/mismatch, final invalid setelah repair, atau must kualitas gagal. Tidak ada rerun otomatis, pergantian model/prompt/cap atau full eval. Catat output/diagnostik aman dan finding konkret. Keberhasilan schema saja tidak berarti jawaban bagus.

## C. Setelah ketiga alur lolos, serahkan app AI nyata untuk owner

Aktifkan hanya trial owner terbatas yang telah disiapkan; jatah Claude tidak dapat dipakai lagi. Conversation baru dan tiga alur yang sama, fixture sintetis. Beri URL, cara masuk existing, file fixture dan instruksi pendek: tanya konsep → upload clear → konfirmasi harga/follow-up. Tidak perlu owner mengulang seluruh UAT mock.

Tuliskan bahwa jawaban baru berasal dari OpenAI; riwayat mock lama tidak berubah menjadi AI nyata. Saat scope/biaya/request habis, app berhenti live dengan pesan jelas, tidak diam-diam kembali ke mock. Beri cara menghentikan proses hanya server mentor. Jika smoke gagal, jangan menyerahkan trial sebagai siap.

## D. Penutupan yang bisa direview

Simpan satu laporan D61-LOCAL-OPENAI-SMOKE dengan source SHA, scope izin, konfigurasi, conversation/turn IDs, tiga jawaban final lengkap yang aman, screenshot UI, verdict must per alur, call records/model aktual, ledger sebelum/sesudah dan biaya. Update STATUS, WORK-NEXT dan checklist agar hanya satu antrean aktif.

Bedakan: SMOKE_APP_REAL_PASS/FAIL (review agent), owner trial NOT_RUN/DONE, dan human acceptance text/gambar PENDING/keputusan eksplisit. Jangan mengisi skor/tanda tangan manusia. Commit/push non-force. Pada jawaban akhir beri hasil smoke, URL trial jika siap, tiga langkah owner dan batas yang masih ada. Jangan meminta owner mengonfirmasi lagi langkah yang sudah diinstruksikan.
