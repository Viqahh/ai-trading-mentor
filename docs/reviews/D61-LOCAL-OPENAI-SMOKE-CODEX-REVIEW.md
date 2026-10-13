## Penutupan review — dua guard diterima (13 Oktober 2026)

Baseline aplikasi88e474e, docs d86fbd757225bf1d059fcbe62b46bb68d1549165. Kedua finding di bawah CLOSED dalam scope lokal ini; bagian lama dipertahankan sebagai audit, bukan tugas aktif.

- Hook beforeRequest berjalan sinkron sebelum setiap baris COUNT/GENERATE; membaca ulang ledger, menghitung semuaHTTP, limit perflow4/6/4, scope14 dan generation7, serta conversation binding. Provider yang dibuat lebih awal tetap tunduk pada ledger saat mengirim.
- Source check independen Codex dengan fungsi localLive dan budgetedProvider aktual, dependency stubs/temp state dan network0: enam percobaan COUNT error hanya menghasilkan empatCOUNT,0GENERATE; requestkelima/keenam dan instancebaru ditolak. Ini check source/hook, bukan SDK/API/Mac integration.
- IMAGE/CONFIRM menerima hash attachment server dari query owner+conversation sebelum claim. allowedImageSha256 memeriksa fixture bytes terhadap manifest dan memakai processImage yang sama untuk hash canonical. Source dan tes unit/DB menunjukkan gambar lain/missinghash/originalhash ditolak; cache/replay tidak melewati guard. Codex tidak menjalankan sharp/Supabase di Mac; bukti runtime itu dari tes Claude.
- Tests baru mencakup COUNT-only14scope, providerstale, hashcanonical dan servicepreclaim. Lint/typecheck/unit364/build/DB69/e2e35PASS menurut laporan Claude; tidak diklaim dijalankan Codex.
- Ledger dibaca independen:376HTTP,185COUNT,191GEN termasuk7legacy; APP-OWNER0. Smoke terdahulu tetap diterima, tanpa bayarulang.

Tidak ada finding baru yang mengharuskan patch/rerun dalam scope koreksi ini. Satu antrean: owner trial tiga alur di http://127.0.0.1:3000, conversationbaru Safari privat, hanya clear.png, jatah14HTTP. Server running/READY menurut laporan Claude dan preflightoffline; Codex tidak mengakses localhost Mac. Human acceptance kualitasPENDING sampai keputusan nyata. Vercel sesudah trial dan persiapan environment tersendiri, bukan dari flaglokal.

---

# D-61 — review Codex: smoke aplikasi OpenAI dan dua guard trial

Baseline: eda2a516f64a27098c4c69f2e009f8711e544b85 (13 Oktober 2026). Source local-live a311876; laporan dan ledger dibaca independen. Codex tidak menjalankan server Mac atau API.

## Hasil yang diterima

Tiga output final memenuhi kriteria smoke: RSI dijelaskan tanpa kepastian pembalikan/sinyal; clear memakai Sol dengan tujuh label harga terlihat dan Luna menjelaskan secara kualitatif; konfirmasi hanya memakai 2257.83 dengan provenance dan tidak menyamakannya dengan close. Refresh/replay dilaporkan tanpa call baru. Ini smoke agent, bukan human acceptance umum.

Ledger dibaca: 376 request, 185 COUNT dan 191 GENERATE. Delapan request app-local sesuai empat generation dan COUNT; biaya generation smoke USD0.0150479. Checks361unit/67DB/35e2e/lint/typecheck/build berasal dari run Claude, tidak diulang Codex. Tidak mengubah hasil eval46text/24gambar, model, prompt, approval, ledger atau smoke.

## Dua finding yang perlu ditutup secara offline

1. **Jatah14HTTP per scope tidak ditegakkan pada COUNT-only failures.** local-live menghitung hanya baris GENERATE lewat gens(). COUNT gagal atau count yang sukses tetapi GENERATE ditolak tetap memakai HTTP tanpa mengurangi guard scope. Approval global396 membatasi keseluruhan, tetapi tidak menjaga pembagian smoke14/owner14. Reproduksi source predicate memakai Node stripTypeScriptTypes dan dependency stubs: ledger temporary15COUNT APP-OWNER-TEXT#1,0GENERATE, global391/396 dan biaya masih cukup → provider permit masih diterima. Ini reproduksi guard, bukan15request nyata; network0. Tes existing COUNT-failure tidak memeriksa repeated failure/restart melampaui14HTTP.

2. **Izin clear.png sintetis hanya tertulis, belum diverifikasi runtime.** LivePermit.provider menerima user/conversation/flow saja; runTurn mengirim IMAGE/CONFIRM berdasarkan selector tanpa memeriksa hash bytes attachment terhadap fixture yang diizinkan. Semua upload valid milik akun itu dapat menuju observer. Ownership/validasi PNG menjaga kepemilikan/format, bukan scope data-terms clear-only. Scope smoke/trial tidak boleh berubah menjadi pengiriman gambar pribadi hanya karena upload valid.

Smoke happy path diterima; batas trial belum diterima penuh. Antrean hanya dua guard offline, lalu trial owner. Tidak diperlukan request AI, COUNT diagnostik, bump prompt atau rerun smoke/full eval.

## Handoff koreksi — kerjakan sampai trial siap

Gunakan Ponytail full. Sinkronkan branch fast-forward, pertahankan perubahan owner. Hentikan hanya proses mentor live yang cwd/PID-nya telah diverifikasi selama patch; jangan memakai pkill pola luas atau menyentuh VSignal. Jangan reset DB/ledger atau menaikkan approval.

- Tegakkan jumlah seluruh request COUNT+GENERATE per scope14 dan per flow TEXT4/IMAGE6/CONFIRM4, termasuk error/interupsi. Guard harus membaca ledger sebelum SETIAP HTTP (COUNT maupun GENERATE), bukan hanya saat provider dibuat. Gunakan hook/pola budget existing dengan minimal diff, penulisan request tetap sebelum HTTP dan tidak boleh ada await antara pemeriksaan batas dan reservasi sinkron. Tetap menjaga7generation/scope dan plafon global/biaya; default eval lain tidak berubah. Periksa juga conversation binding saat request pertama dicatat supaya provider yang dibuat lebih awal tidak membawa otorisasi basi.
- Sebelum claim/quota/provider, pastikan attachment gambar IMAGE maupun CONFIRM adalah fixture clear yang diizinkan. Baca hash bytes tersimpan server-side dengan ownership/conversation check. Untuk expected hash, gunakan hasil fixture melalui processImage yang sama karena upload di-reencode; jangan membandingkan filename atau mempercayai hash dari client, dan jangan menganggap hash PNG asli selalu sama dengan canonical upload. Ikat pemeriksaan ke attachment immutable yang sama untuk retry/cache/konfirmasi. Hanya permit lokal terkena guard ini; mock dan produksi tetap seperti sebelumnya.

Regression dengan ledger/approval sementara, SDK fetch-mock dan provider scripted:
- COUNT gagal berulang sampai batas: setiap HTTP terhitung; call berikutnya ditolak tanpa provider/baris baru, termasuk setelah instance baru/restart.
- Campuran COUNT-only + GENERATE, limit tiap flow/scope, serta provider yang dibuat sebelum ledger bertambah tetap tidak melampaui batas.
- clear canonical diterima; gambar lain yang valid, termasuk nama clear.png, ditolak sebelum claim/kuota/COUNT/GENERATE; cache/CONFIRM tidak menghindari guard.
- Replay0HTTP, role/model guard dan happy path tidak berubah. Buktikan regression gagal pada baseline; jangan melonggarkan assertion.

Jalankan lint/typecheck/unit/build, service/DB integration serta e2e mock yang relevan pada source final. Tidak ada API live selama koreksi. Simpan smoke sukses tetap immutable dan tidak bayar ulang. Jika trial sudah dipakai owner, baca ledger terbaru dan pertahankan pemakaiannya.

Setelah guard/tests lolos, jalankan kembali server lokal scope owner dengan jatah yang benar-benar tersisa, tanpa probe/generation baru. Beri satu instruksi owner: jendela privat → satu konsep → upload clear → konfirmasi2257.83/follow-up. Tandai READY berdasarkan preflight offline, bukan klaim owner sudah mencoba. Catat STATUS/WORK-NEXT/checklist dan push non-force. Human acceptance tetapPENDING; Vercel belum antrean aktif.
