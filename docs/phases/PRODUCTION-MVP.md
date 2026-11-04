> **D-84 CI PASS, 22 Oktober 2026 — belum deploy.** Source aplikasi `572d93d47302e9261233d61b658a9a4fb8725404` lolos [CI39813787550](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39813787550): lint/typecheck,574 unit,100 DB,19 UI mock,upload3/3,E2E63/63,build,enam trace,audit secret2 nilai/1196 file nihil. Alasan biaya gambar, pesan pembatasan parsial dan identitas Production/Preview telah dikunci tes. Regression server FAIL pada bd7c203/PASS baru; tes off/on baru memakai mock, bukan bukti hosted. Login SSO Vercel masih menghalangi browser pengujian; permintaan login aman tidak selesai, scope belum ditoggle. Tidak ada panggilan model, perubahan budget/ledger/approval/expiry/Auth/env/migration, merge atau deploy. Langkah tersisa: login pada sesi browser pengujian untuk drill hosted tanpa AI; rilis perbaikan kode harus dibedakan dari penerimaan seluruh Production.

> **D-84 — alasan pembatasan AI, 22 Oktober 2026 (belum deploy).** Server membedakan kekurangan biaya dari batas request/model; penolakan biaya IMAGE menyebut analisis gambar baru. UI menampilkan alasan saat sebagian alur masih tersedia, memakai alasan server pada tombol upload, menjelaskan bahwa semua batas kuota berlaku bersamaan, dan tidak menyebut pembatasan Production chart sebagai Preview. Tidak mengubah izin, hitungan/reservasi, model, prompt, budget, ledger atau schema. Regression alasan gambar gagal pada source bd7c203; suite permit22 PASS dan lint berkas berubah PASS lokal. UI baru menguji pembatasan gambar parsial dan pesan chart Production; full CI diperlukan. Browser hosted berhenti di login SSO Vercel sebelum app; scope belum ditoggle, hosted kill-switch drill belum dijalankan. Tidak ada panggilan model.

> **Readiness reconciliation, 22 October 2026:** [current evidence and exact gaps](../reviews/PRODUCTION-READINESS-20261022.md). Canonical D83 build/CI verified; beginner Guide and owner mobile layout accepted within documented coverage. Actual smoke balance:12 HTTP/USD0.1478566; IMAGE preflight needs USD0.1624 and is blocked. Hosted kill-switch off/on and current-prompt chart/image acceptance remain unproven. No new model calls, budget changes or release promotion.

> **22 Oktober 2026 — hasil review setelah konfirmasi owner.** Owner menjawab "iya sudah" setelah pengecekan UI HP; penerimaan layout/scroll dicatat berdasarkan laporan owner, bukan pengukuran Safari oleh agent. Perangkat/versi iOS dan rincian keyboard tidak dilaporkan. SELECT-only atas lima turn Production percakapan `9a5d8fef` (03:19–03:21 UTC, prompt `ta2-p10`, schema3) membuktikan: mulai Guide→klarifikasi; topik pemula→langkah1 dengan definisi dan contoh; minta contoh sederhana→tetap GUIDE langkah1 tanpa assessment; jawaban salah→INCORRECT tetap langkah1 dengan koreksi; jawaban benar→CORRECT maju langkah2. Kelima turn COMPLETED tanpa error. Tidak ada panggilan model baru, deploy, atau perubahan budget/ledger. Bukti terbatas pada satu skenario teks pemula sampai awal langkah2; PARTIAL, penyelesaian seluruh Guide, level lain dan gambar tidak diuji oleh skenario ini.
>
> **Langkah berikutnya:** rekonsiliasi checklist kesiapan Production terbatas dengan bukti rilis/cloud yang sudah ada, terutama coverage chart/gambar, batas biaya dan kill switch; tandai hanya gap yang belum punya bukti. Jangan meminta ulang uji Guide/UI identik, menambah kuota, membuka signup, atau mengklaim siap publik dari skenario ini.

> **D-83 release, 22 Oktober 2026 — independent mobile cards.** Mengoreksi D-82: halaman scroll antar dua kartu, bukan mencetak seluruh history ke halaman. Chart clamp320–480 px; history clamp360–600 px dengan scroll sendiri, font17 px; composer di bawahnya dalam kartu. Chart tetap ada saat mengetik/Mode/layar pendek. Checklist: [x]2 vs12 pesan tidak menambah tinggi halaman; [x]wheel di chat tidak menggeser halaman, wheel di luar tidak menggeser history; [x]Home/End mencapai pesan pertama/terakhir; [x]chart besar, context Detail/fokus/blur/resize, Guide/font/kuota, input dan tanpa overflow horizontal; [x]screenshot375×560/390×844 ditinjau; [x]source`b0c7c5d` [CI](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39806584967) PASS 572 unit/100 DB/17 UI/upload3/E2E63/lint/typecheck/build/trace/audit; [x]exact-source Production/canonical/SSO diverifikasi. [x]Penerimaan UI HP berdasarkan laporan owner; rincian perangkat/keyboard tidak dicatat. Tidak ada panggilan model atau perubahan prompt/budget/ledger/Auth/env/migration.

> **D-82 release, 22 Oktober 2026 — readable mobile chat.** Owner mengganti persyaratan satu viewport dengan scroll halaman alami. Jawaban/soal17 px dan spasi paragraf; chart utuh, kontrol membungkus, kuota disclosure dan input mengikuti percakapan dengan safe-area padding. Desktop tetap scroll panel. Checklist: [x] mobile375×560/390×844, chart manual/fokus/blur/Detail/resize, jawaban panjang polling dan reload gambar, tanpa clipping/overflow horizontal, input terjangkau; [x] screenshot mock ditinjau; [x] source`5b9641d` [CI](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39720075309) PASS lint/typecheck,572 unit,100 DB,17 UI,upload3/3,E2E63/63,build/trace/audit; [x] exact-source Production READY/canonical/SSO diverifikasi. [ ] Keyboard/toolbar Safari nyata pada revisi ini. Tidak ada panggilan model, perubahan budget/ledger/Auth/env atau migration.

> **D-81 release, 22 Oktober 2026:** source76c2ab2 CI39652270390 PASS (572 unit/100 DB/15 UI/3 upload/63 E2E, build/trace/audit bersih); migration80 diterapkan/hash cocok, build exact source READY dan canonical diverifikasi. Alokasi smoke80 HTTP aktif, tetapUSD1 dalam totalUSD5/250/125; ledger/expiry/fase tidak berubah. Owner refresh dan menjalankan skenario teks maksimal5 respons dari WORK-NEXT. Kualitas Guide tetap menunggu hasil uji nyata.

> **D-80 release, 22 Oktober 2026:** app source816f7c7 lolos CI39647736638 (572 unit/100 DB/15 UI/3 upload/63 E2E, build dan audit bersih), build Production READY, canonical diverifikasi. Checklist kontrak/pipeline/UI selesai; kualitas semantik model nyata tetap pending uji owner. Tidak mengubah budget/ledger/expiry atau fase.

> **D-80, 22 Oktober 2026 — implementasi offline:** pilihan tingkat materi opsional pada Custom Rules dan aturan Guide bertahap. [Paket review kualitas](../reviews/D80-GUIDE-CLARITY.md). Checklist aktif: unit regression6 PASS baru/FAIL lama; UI/pipeline/CI penuh pending; kualitas model nyata pending. Belum deploy perubahan D-80 atau mengubah budget/ledger.

> **D-79, 22 Oktober 2026:** perbaikan Guide `26bee81` lolos CI39642379464 dan review independen28/28. Deploy exact source 26bee81 sudah READY; canonical mengarah ke build baru, enam trace/audit secret bersih. Owner dapat refresh untuk uji ulang. HELP_WITH_PENDING tanpa grading menjaga langkah dan soal aktif; PARTIAL/INCORRECT tidak maju. Bukti model nyata masih pending. Amendment smoke60 D-78 sudah dirilis sebelumnya; cap, ledger, expiry dan fase tidak berubah dalam perbaikan Guide.

> **Amendment owner21 Oktober2026 (D-78):** tambahan20 HTTP smoke disetujui: batas60 HTTP, biaya smoke tetapUSD1; totalUSD5/250 HTTP/125 generation dan expiry existing tetap. Implementasi approval/schema/RPC baru perlu CI dan deploy sebelum berlaku. Tetap fase smoke, Guide belum diterima. Tidak menghapus pemakaian sebelumnya atau meminta consent palsu. Catatan batas40 di bawah adalah keputusan sebelumnya.

> **Checkpoint aktual 21 Oktober 2026, 18.22 ICT — Production owner dalam fase smoke, belum diterima sebagai rilis selesai.** Canonical origin telah diperbaiki ke https://ai-trading-mentor-production.vercel.app; owner terverifikasi dan chart terlihat pada screenshot owner. Deployment `dpl_G2d3GdkVnNFLADNCzDjo98Dhcz34` READY dari app source `1281a19`; enam trace/audit7 nilai/737 file nihil. CI source itu PASS531 unit/100 DB/14 UI/3 keyboard/63 E2E. Signup ditutup kembali dan SSO all deployments. Jatah yang sudah disetujui aktif sekali21 Okt11:22:37Z sampai4 Nov11:22:37Z: USD5/250 HTTP/125 generation, smokeUSD1/40 HTTP di dalam total. Consent masih null dan request0; smoke jawaban nyata/kill switch/penerimaan masih pending. Auth URLs canonical dan cleanup env salah Preview belum diverifikasi. [Bukti/checklist aktual](../reviews/PRODUCTION-CLOUD-SETUP.md). Bagian berikut merekam checkpoint sebelumnya.

> **Update 21 Oktober 2026 — belum dirilis.** Target Supabase/Vercel Production sudah dibuat terpisah; schema/RLS/cron diverifikasi. Migration lock search_path baru lolos 14 SQL tests, CI penuh perubahan ini belum selesai. Signup Supabase masih default terbuka: konfigurasi Auth/credential/akun owner melalui dashboard adalah blocker sebelum deploy. [Bukti dan langkah berikutnya](../reviews/PRODUCTION-CLOUD-SETUP.md). Catatan di bawah merekam kondisi sebelumnya.

# Production MVP — paket persiapan rilis

20 Oktober 2026 · D-74 · Status: implementasi dan CI penuh PASS pada d70a7d5; target/rilis Production belum selesai.

## Tujuan dan batas pekerjaan

Owner meminta menyelesaikan produk agar nyaman dipakai di Production. Target kerja yang disarankan adalah **MVP Production terbatas, akun owner dahulu**, lalu akses undangan setelah fase ini stabil. Owner menyetujui paket awal pada 20 Oktober dengan jawaban “ok next kerjain aku setuju”: USD5 / 250 HTTP / 125 generation selama 14 hari, termasuk smoke 40 HTTP / USD1. Consent konteks tetap diwajibkan di app. Biaya infra tambahan dan penerimaan hasil yang belum diuji tidak dianggap disetujui.

Alur yang harus utuh: login → percakapan → pilih konteks teks/chart historis/upload satu chart → respons nyata tervalidasi → riwayat/reload/retry → hapus gambar. Guide, Check dan Custom Rules memakai kontrak yang sudah ada.

Chart live, broker, multi-chart/compare TA4, perubahan merek dan penyimpanan pilihan collapse tidak diperlukan untuk MVP ini. Tidak mengulang M1/M2/M3, pilot tiga tester atau D-68 yang telah diterima dengan keterbatasan.

## Bukti saat audit

- Source default branch: `35ae6d8a0bfcadd3458ac7c48827952d9022e664`; PR [#1](https://github.com/Viqahh/ai-trading-mentor/pull/1) sudah merged, bukan draft tertunda.
- Run terakhir pada source PR: [39357682211](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39357682211), SHA `b3408fb`: lint/typecheck, unit 487, DB 99, keyboard upload 3/3, baseline E2E 62, build + lima trace + audit secret 2 nilai/1196 file PASS. Angka ini hasil run sebelumnya, bukan tes baru pada paket dokumentasi ini.
- UAT owner desktop/mobile dan Safari telah diterima. Tidak meminta pengulangan pemeriksaan identik.
- Pembacaan Vercel 20 Oktober: pencarian `ai-trading-mentor` pada team yang terhubung mengembalikan satu project, `ai-trading-mentor-preview` / `prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4`. Metadata env seluruhnya target Preview; `hiddenProductionEnvCount=0`. Tidak ada env target Production yang terdaftar pada project itu. Tidak menyimpulkan tidak ada project di akun/team lain.
- Deployment terakhir pada project tersebut tetap READY: `dpl_3s2Tn6kp3idNynqYLHTdufX8rt5w`, target null (Preview), SSO aktif.
- Supabase Preview yang tercatat: `nsjyakdlrlmhcoliqddo`. Tidak mengaudit ulang Auth, migrations, cron, ledger atau scope DB dalam pekerjaan ini. Checkpoint 624 HTTP / USD1.4985133 adalah bukti historis, bukan rekonsiliasi baru.
- Pilot tiga tester sudah dilakukan: [laporan TA5](../reviews/TA5-PILOT-REPORT.md). D-68 tetap ACCEPT WITH LIMITATIONS. Itu tidak otomatis memenuhi evaluasi chart historis ke model, gambar arbitrer, atau environment Production yang belum ada.

## Gap nyata, bukan daftar fitur tambahan

| Jalur | Kondisi source saat audit sebelum D-75 | Syarat selesai untuk rilis |
| --- | --- | --- |
| Display chart historis | `historicalAccess` hanya mengizinkan lokal atau akun terdaftar pada project Preview; Production ditolak | Izin Production terpisah, default off, terikat project + akun sesi. Ownership/hash/attribution/source historis tetap diperiksa. Review asal fixture tidak ditulis ulang. |
| Chart historis → AI | `runTurn` menolak PLATFORM_DATA pada provider nyata sebelum claim/kuota | Flow budget chart yang eksplisit, izin data dan evaluasi isi E17/E18 serta grounding; tidak sekadar menghapus guard. |
| Teks nyata | Permit hosted hanya `VERCEL_ENV=preview`, project/origin/akun/scope uji cocok | Permit Production terikat environment/project/origin/akun dan budget server. Key saja tidak boleh membuka akses. |
| Gambar milik owner | Permit hanya menerima hash clear + dataset uji yang disetujui; persetujuan trial mencantumkan penyimpanan Preview | Kebijakan izin upload Production dan consent yang sesuai; satu panel, tetap kualitatif, harga gambar nyata tetap tidak bisa dikonfirmasi sebagai harga. Jangan mewariskan persetujuan hash trial ke semua gambar. |
| Pemakaian sehari-hari | Scope uji terikat satu percakapan, batas generation/HTTP adalah jatah uji | Beberapa percakapan owner harus nyaman dipakai tanpa reset scope manual; batas agregat lintas percakapan tetap atomik dan tidak memberi jatah tambahan lewat percakapan baru. |
| Data/environment | Semua credential target yang terdaftar hanya Preview | Vercel Production dan Supabase Production terpisah dari Preview; akun/riwayat tidak dipindahkan otomatis; target dan biaya penyediaan diverifikasi dahulu. |
| Operasi | Retensi, limiter, ownership, ledger, audit bundle sudah ada dan pernah diuji | Verifikasi penerapan migration/cron/config pada target baru; smoke di build Production yang benar; pemantauan error/biaya dan prosedur mematikan AI diuji. |

Tidak ada klaim bahwa hanya chart yang tersisa. Dasar engineering sudah ada; batas penggunaan production perlu dibuat nyata.

## Scope implementasi paling pendek

1. **Runtime dan budget Production.** Pakai adapter OpenAI, validator, RPC budget/limiter, serta pola consent yang ada. Pisahkan izin Production dari flag dan scope Preview. Tambahkan aturan budget lintas percakapan untuk scope Production tanpa mengubah semantics scope uji lama. Catat kontrak sebelum migration additive bila diperlukan. Jangan mengaktifkan fallback atau provider tiruan pada Production.
2. **Konteks yang berfungsi.** Buka display historis hanya lewat izin target yang baru; tambah izin turn chart yang tetap berpagar budget dan provenance. Untuk upload, tampilkan batas kualitatif dan consent penyimpanan/provider dengan jujur. Multi-panel tetap meminta satu panel dan angka tanpa provenance tetap ditolak; jangan membuat feed live, harga atau candle baru.
3. **Target rilis.** Rekomendasi nama Vercel `ai-trading-mentor-production`, Supabase terpisah. Nama adalah usulan, bukan resource yang telah dibuat. Supabase ref/project ID/origin final belum tersedia. Provisioning menunggu pemeriksaan plan/kapasitas/biaya; jangan membuat resource berbayar tanpa nominal yang jelas.
4. **Pengujian dan rilis.** Selesaikan checks di bawah, siapkan build dengan env Production tanpa mengalihkan domain dahulu, smoke build yang sama, baru promosikan bila lolos. Signup tetap tertutup; akun selain owner tidak memperoleh akses AI. Undangan/SMTP sendiri menjadi fase berikutnya saat ada pengguna lain.

Tidak perlu menambah dependency, framework, provider baru, semantic cache atau rewrite UI.

## Batas aktivasi awal — DISETUJUI 20 Oktober 2026

Keputusan owner dicatat pada D-75 dan evals/openai-approval-production.json; aktivasi belum dilakukan, ledger belum berubah:

| Batas | Keputusan |
| --- | --- |
| Pengguna | Satu akun owner terverifikasi pada Supabase Production baru |
| Periode | 14 hari sejak aktivasi, tanpa perpanjangan otomatis; D-95: batas keras 21 hari, tiap perpanjangan keputusan owner |
| AI agregat | Maksimum **USD5**, **250 HTTP**, **125 generation**; berhenti pada batas yang lebih dahulu tercapai |
| Smoke rilis | Maksimum **40 HTTP / USD1**, bagian dari jatah di atas, bukan tambahan |
| Per user per hari | Pertahankan baseline 30 turn, 20 upload, 10 analisis gambar |
| Request | COUNT dan GENERATE, gagal serta repair tetap dihitung; reservasi atomik sebelum HTTP; tidak ada retry/rerun berbayar otomatis |
| Model | Pertahankan profil peran yang telah dievaluasi; tarif Standard telah diperiksa 20 Oktober; akses key Production belum diuji. Detail reservasi COUNT dan sumber tarif ada di laporan implementasi. |
| Biaya infra | Terpisah dari USD5 AI; plan/harga aktual Vercel dan Supabase belum diverifikasi dan belum diizinkan bila berbayar |
| Pengaman | Flag env + DB kill switch, batas agregat lintas percakapan, origin tepat, ownership, retensi, fallback off |

Budget awal ini hanya jatah validasi dan penggunaan owner, bukan biaya bulanan operasional. Setelah habis/berakhir, hentikan; penambahan budget memerlukan keputusan baru. Bukti evaluasi D-68/TA5 tidak diulang tanpa perubahan relevan. Slot smoke chart baru perlu review isi sebelum unit berikutnya bila kondisi stop bergantung pada isi.

## Gate yang harus benar-benar lulus

- [x] Source/merge, konfigurasi Vercel yang tersedia, dan guard runtime diperiksa.
- [x] Catat scope, gap, urutan perubahan, batas aktivasi usulan dan rollback.
- [ ] Konfirmasi target Production dan biaya provisioning; credential dimasukkan langsung oleh owner lewat sarana aman, tidak ditempel ke chat/log.
- [x] Catat keputusan nominal/periode AI dan approval Production terpisah; consent sebelum pemrosesan diberlakukan di app (belum dicatat oleh akun Production).
- [x] Implementasi offline runtime Production + budget lintas percakapan, chart dan izin upload/consent.
- [ ] Regression: salah environment/project/origin/akun/consent/approval/budget ditolak sebelum claim/kuota/HTTP; Preview flags tidak membuka Production.
- [ ] Regression: dua percakapan dan request paralel tetap tunduk pada satu jatah; replay/retry/version/lease fencing tetap benar.
- [ ] Regression: chart memakai snapshot/evidence yang sama; image tetap kualitatif dan ownership/retensi tidak turun.
- [ ] Lint, typecheck, unit, DB, UI, baseline E2E, build/lima trace/audit secret pada source final; failure diselidiki tanpa melonggarkan assertion.
- [ ] Verifikasi target DB dan migration/cron additive; tidak reset/copy database Preview.
- [ ] Evaluasi live terarah chart dan izin gambar baru sesuai approval; tidak mengklaim evaluasi fixture lama mencakup semua upload.
- [ ] Build Production bertahap tanpa pengalihan domain, smoke exact build, periksa error/biaya, uji kill switch, lalu promosi.
- [ ] Catat SHA/deployment/target/hasil aktual dan rollback; baru nyatakan Production terbatas siap.

## Smoke dan rollback

Smoke Production harus meliputi login, sesi ditolak untuk akun lain, teks nyata, historical Explain/Guide/Check yang merujuk bukti benar, upload yang diizinkan, consent, reload/riwayat/retry, penghapusan gambar, serta batas biaya. Untuk perubahan layout/keyboard baru, uji hanya dampak yang berubah; UAT Safari yang telah lolos tidak dihapus.

Pada rilis pertama belum ada deployment Production sehat sebelumnya: rollback berarti **matikan scope DB lalu flag AI, hentikan promosi/domain atau kembalikan halaman maintenance**. URL Preview lama adalah pembanding dan jalur review, bukan deployment rollback Production. Setelah ada rilis Production sehat, gunakan deployment sehat itu sebagai rollback. Migration additive tidak di-rollback destruktif; riwayat/ledger tidak dihapus untuk mengembalikan jatah.

## Hasil pekerjaan ini

Implementasi dan hasil aktual: [PRODUCTION-MVP-IMPLEMENTATION](../reviews/PRODUCTION-MVP-IMPLEMENTATION.md). Migration baru diuji di PGlite, belum diterapkan ke cloud. CI penuh [39453864429](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39453864429) PASS pada d70a7d5: 529 unit, 100 DB, 14 UI, 3 keyboard, 63 E2E; build enam trace dan audit 2/1196 nihil. Tidak ada deploy/provisioning, perubahan Auth/env/cloud, email, call model atau aktivasi AI. Approval merekam keputusan owner; saldo ledger historis tidak diubah. **Gate Production belum ditutup.**
