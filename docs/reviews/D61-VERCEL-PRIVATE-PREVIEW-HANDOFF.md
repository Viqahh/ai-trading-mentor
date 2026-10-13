# D-61 — Vercel Preview privat dengan OpenAI nyata

Tujuan: versi online yang bisa dicoba owner tanpa server Mac, memakai pipeline/model yang sudah lolos. Saat owner mengirim handoff ini sebagai instruksi ke Claude, kerjakan persiapan hingga preview teruji dalam satu milestone. Bukan production/public pilot. Gunakan Ponytail full dan panduan Vercel yang tersedia; jangan mengganti provider dengan AI Gateway atau model baru hanya karena hosting.

## Checkpoint dan scope

Branch feat/ta1-text-mentor; docs checkpoint02dee29c007103f45f99bfbc34caa410393a11ea, source terakhir88e474e, smoke realApp eda2a516. Sinkronkan fast-forward dan pertahankan perubahan owner.

Sudah selesai: eval46text/24gambar, reviewAI, UI/Safari retest, tiga alur smoke app nyata dan dua guard permit. Owner13Okt17:45–17:49WIB menyatakan sudah mencoba dan memperkirakan loading5–10detik; ini laporan owner, bukan pengukuran atau acceptance rubric formal. Jangan mengulang eval/optimasi/streaming atau memalsukan human scores. Periksa turn/ledger trial terbaru secara read-only dan catat hasil aktual; Git terakhir376HTTP tidak berarti Mac masih376.

Scope preview: hanya owner terautentikasi, teks edukasi sintetis + fixtures/ta3/clear.png REVIEWED, satu conversation trial; modelSol observer ta3-o2 cap2000 dan Luna tutor/text ta3-p5/ta2-p6 cap2400, low/auto/storefalse/retrynone/fallbackfalse. Tidak membuka gambar pribadi, chart historis live, public signup, TA4 atau production.

## 1. Inventory hosting dulu, tanpa menebak target

Periksa akun/CLI Vercel, team/project/linkage, Supabase cloud dan kapasitas plan existing. Gunakan satu project Vercel AI Trading Mentor dan satu database/Auth Supabase khusus preview; jangan memakai DB/project VSignal/ManualBuilder/MutasiPakan. Jangan membawa URL127.0.0.1:54321 ke Vercel, mengekspos Supabase lokal lewat tunnel, atau mengunggah seluruh .env.local.

Bila target dedicated sudah tersedia dan akses jelas, lanjut. Bila belum ada, siapkan kode/konfigurasi/checks yang independen dahulu, lalu ajukan SATU pertanyaan gabungan berisi target project/team, Supabase khusus preview dan akses login yang benar-benar kurang. Jangan meminta key di chat atau mengarang resource. Jangan membuat/mengupgrade resource berbayar tanpa keputusan owner; cek terms/plan yang sesuai penggunaan. Tidak perlu CI baru, domain, CDN/storage baru atau Neon pengganti Supabase.

Hasil inventory: ID/nama project dan environment, cloudprojectref, lokasi DB/runtime, authmetode yang tersedia, status secret configured (tanpa nilai), migrations yang belum diterapkan.

## 2. Adaptasi minimum untuk preview, bukan bypass guard lokal

Temuan source:
- localLive menolak NODE_ENV=production dan origin selain loopback; Vercel Preview menjalankan build production. Jangan mengubah NODE_ENV ke development untuk mengakali guard.
- budgetedProvider dan local-live menulis/membaca ledger lokal dengan fs; itu tidak menjadi state budget bersama/durable di serverless.
- DB/Auth/bytes attachment saat ini pada Supabase lokal.
- Upload body maksimum5MiB; Vercel Function membatasi request/response4.5MB. Scope preview harus punya batas efektif di bawahnya.

Pertahankan permit lokal/defaultproduction. Tambahkan izin PREVIEW yang eksplisit: environment Vercelpreview, project/environment yang ditetapkan, owner cloudAuth ID, originHTTPS tepat, scope/version/budget yang terikat. Production tanpa izin tetap menolak AI; header client tidak dapat mengaktifkan preview. Sediakan kill switch; API key ada hanya server, service role tidak masuk browser.

Gunakan Supabase yang sama untuk budget preview durable: satu mekanisme reservasi atomik + recordrequest/usage append-only. COUNT dan GENERATE masing-masing diotorisasi/dicatat sebelumHTTP, dengan harga/cap perrole, limit perflow/scope, bindingconversation, deadline, unknownusage tetapreservasi. Reuse pembentuk payload/COUNT/adapter/pipeline dan rumusbiaya existing. Ekstraksi IO minimal boleh; jangan menduplikasi budget/pipeline atau membangun framework pembayaran.

Reservasi harus benar pada dua function paralel, redeploy/cold start, duplicate/replay, COUNTerror, repair dan workerleasekedaluwarsa. Jangan memakai memory/file/tmp sebagai sumberkebenaran, atau melemahkan hook sinkron lokal. AwaitDBreservation sebelumHTTP; kegagalan reservasi berarti0HTTP. Idempotensi reservasi saja tidak boleh menyebabkan duplikatHTTP pada replay.

Gunakan migration additive ke schema preview. Sebelum apply, assert targetprojectref sesuai; jangan mengedit migration diterapkan/reset/importdata pengguna. User preview memakai password/akun privat yang diset aman oleh owner, bukan password dev publik dari .env.example. Auth verifikasi/ownership/RLS/grants existing tetap.

Untuk menggabungkan biaya dengan eval/lokal: tutup proses/permit live lokal yang sudah selesai, freeze dan rekonsiliasi checkpoint ledger terbaru, lalu seed/import histori request+usage ke budget preview secara idempotent dengan ID asli. Jangan membuat request fiktif untuk reservasi batch atau menghitung biaya dua kali. Selama scope preview berjalan, jangan menjalankan eval/lokal dari allowance yang sama. Setelahnya ekspor receipt baru dan gabungkan append-only berdasarkan ID; jika tidak bisa memastikan batas kumulatif, jangan mengaktifkan API.

Bytes attachment tetap privat dalam Postgres sesuai desain existing untuk trial kecil; tidak perlu migrasi storagebucket. Hashcanonical clear-only tetap diverifikasi server untuk IMAGE/CONFIRM/cache; bundle fixture/manifest yang diperlukan atau pin expectedcanonicalhash terpercaya dari build yang diverifikasi. Ownership, retry/fencing dan masking readpaths tidak berubah.

Untuk upload raw viaFunction, cap preview konservatif4MiB pada client, Content-Length precheck, streamcounter, outputPNG hasilreencode dan contentresponse; defaultlokal5MiB boleh tetap. UI/errorcopy harus sesuai cap efektif. Jangan hanya menangani413 setelahplatformmenolak. Clearfixture kecil wajib berfungsi.

Origin exact dari konfigurasi/deploymentVercel yang dipercaya; jangan mengizinkan seluruh *.vercel.app atau Host sembarang. AuthURL/site/resetredirect sesuai URL preview project. Login/session/upload/content/delete/GEThistory harus bekerja setelahHTTPS dan refresh. RuntimeNode/sharp/functiondeadline60detik harus kompatibel; pilih region dekatDB. Buktikan cleanupattachment existing bisa dijalankan pada cloudpreview; jangan mengklaim otomatis tanpa scheduler nyata.

## 3. Checks sebelum deployment/API

- Testbuildproduction: localpermit tidak menyala; previewpermit valid hanya target/owner/scope yang benar; production/public/foreignorigin/nonowner/gambarasing ditolak0HTTP.
- BudgetSQL: concurrentreserve tidak melampaui HTTP/USD; COUNT-only error ikutcap; coldstart/redeploy tidakreset; globalcheckpoint tidakdoublecount; replay/staleattempt0HTTP.
- Pipeline/body/prompt existing tidak berubah; clearcanonical, UNKNOWN/provenance/konfirmasi/retry/GET tetapaman; key/bytes tidak tercatat.
- Upload batas efektifpreview dan authsession tested melalui route.
Jalankan lint/typecheck/unit/build + DB/e2e relevan sekali pada finalsource. Tests memakai provider tiruan/fetchmock, tidak menyentuh networkAI. Bedakan fixture engineering dan datahasilmodel. Perbaiki bug nyata minimal; jangan melonggarkan checks agar deployhijau.

## 4. Izin smoke preview kecil dan deployment

Handoff yang dikirim owner memberi scope proposal operasional: satu smoke integrasi preview, maksimum7generation/14HTTP dan USD0.12 committed tambahan, termasuk allowanceCOUNT existing. Tetap di dalam plafon global424HTTP/USD2.50 setelah ledger trial terbaru direkonsiliasi. Scope baru CLOUD-PREVIEW-TEXT#1 / IMAGE#1 / CONFIRM#1 dicatat dalam approvalnotes; local-only approval tidak diam-diam berlaku di cloud. Bila sisa tidak cukup, laporkan hitungan aktual dan jangan menaikkan plafon. Tidak ada probe/rerun/full eval lain.

Deployment hanya Preview privat, tidak vercel --prod/promote/merge. Verifikasi team/project/commit/environment tepat. Env key dimasukkan lewat Dashboard/CLI Secret yang scopedPreview; jangan overwritemenyalin .env.local atau mengirimsecret ke log/chat. Secret API baru aktif hanya setelah cloudbudget/auth/fixtureguard READY. Lindungi deployment dengan opsi tersedia dan appownerallowlist; jangan menonaktifkan login untuk mengatasi protectionwall.

Jika target+akses tersedia, jalankan previewdeploy, periksa build/runtime, lalu smoke viaURL nyata:
1. satu konsepRSI, Luna;
2. clear.png → Sol/Luna, tanpa angka belumdikonfirmasi/liveclaim/sinyal;
3. pilih2257.83 dari observasi aktual → Luna/cacheobserver0; refresh/replay0HTTP.
Reviewmust peralur sebelumlanjut. Stop pada providererror/incomplete/modelunknown/mismatch/finalinvalid/qualityfailure; tidak ganti model/prompt/cap atau rerun otomatis.

Simpan call/COUNT/usage modelaktual, ledgerDB dan requestID/turnID, jawabanfinal aman, screenshot, latency terukur peralur, biaya dan gate verdict. Jika ketigalolos, berikan URL+cara login owner dan jawaban yang sudahdireview; smoke lulus tidak memberi jatah chatting tanpa batas. Batas trial lanjutan/realimage ditetapkan tersendiri; jangan menyajikan mock seolahAI nyata jika izin habis.

## 5. Penutupan satu antrean

Update STATUS/WORK-NEXT/checklist dengan keadaan aktual: triallokal owner report, hostingresources, codechanges/checks, previewURL/commit, migrationstatus, auth/cleanup, APIusage/budgetremaining, AIagentverdict vs humanacceptance. Preserve laporan46/24/smoke lama dan ledger. NoAPIrelease jika blockerhosting nyata belum selesai; jangan mengklaim deployed/READY hanya dari nextbuild.

Jawaban akhir ringkas: URL bila berhasil, apa yang bekerja, hasilsmoke, biayanya, dan satu langkahowner berikutnya. Jika aksesresource belumtersedia, satu daftar konkret yang perlu owner isi, dengan seluruh persiapan independen sudah selesai. Tidak membuat antrean optimasi5–10detik atau membuka fase lain.

Sumber resmi untuk diverifikasi kembali saat implementasi:
- https://vercel.com/docs/functions/limitations (payload4.5MB)
- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/environment-variables/system-environment-variables
- https://vercel.com/docs/deployments
- https://supabase.com/docs/guides/auth/redirect-urls
