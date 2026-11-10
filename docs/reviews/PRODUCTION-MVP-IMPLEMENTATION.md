> **Update cloud 21 Oktober 2026:** target Production terpisah + schema telah dibuat. Advisor search_path ditutup lewat migration baru; regression lokal 14 PASS, CI baru belum selesai. Auth signup masih terbuka secara default dan harus ditutup sebelum deploy. [Bukti provisioning dan blocker](PRODUCTION-CLOUD-SETUP.md). Laporan offline di bawah historis.

# Production owner MVP — implementasi D-75

20 Oktober 2026 · source dasar cc53a00 (persiapan), default branch 35ae6d8 · belum dirilis.

## Perubahan

- Production permit terpisah dari Preview/local. Target Vercel, origin sistem HTTPS, Supabase ref dan UUID sesi owner harus cocok. Resource Preview yang diketahui ditolak sebagai target Production. Key atau flag Preview saja tidak memberi izin.
- Approval Production mencatat persetujuan owner: 14 hari sejak aktivasi, USD5/250 HTTP/125 generation; smoke USD1/40 HTTP bagian dari total. Loader Preview/eval menolak scope baru. Model/manifest historis diikat ke approval; review fixture asli tidak ditingkatkan.
- Migration additive 20261020000001 menambah identitas owner, waktu aktivasi/expiry dan fase rilis pada scope existing; membuat RPC Production baru. Tidak membuat scope/account/consent aktif atau mengubah semantics RPC Preview lama.
- Satu budget agregat lintas percakapan. Reservasi di bawah advisory lock yang sama dengan ledger lama; cek owner percakapan, consent, expiry maksimal 14 hari, kill switch, cap HTTP/generation/USD serta smoke sebelum setiap COUNT/GENERATE. Penggantian fase setelah provider dibuat menolak request lama. Jatah tidak direset saat berpindah percakapan, restart atau promosi.
- Chart historis dapat diberi izin display dan AI Production secara terpisah; service mengirim flow CHART ke permit. Source/candle/reference/ownership/provenance dan validasi angka tetap. Preview tetap display-only untuk chart.
- Upload Production menerima hash PNG milik percakapan setelah consent; gambar nyata tetap kualitatif, konfirmasi harga tetap diblokir oleh kebijakan existing. Ketentuan Production menjelaskan pemrosesan OpenAI, hak upload dan retensi Production.
- Menu akun menawarkan percakapan baru dan 25 percakapan terbaru milik sesi. Navigasi dokumen sengaja mereset chart/gambar/pending; scope uji lama yang terikat satu percakapan tidak menawarkan perpindahan ini.
- Build memeriksa enam trace, termasuk Learning Hub, serta approval Production dan manifest historis. Tidak menambah dependency, model, prompt, fallback, feed live atau migrasi data Preview.

## Hasil aktual sebelum CI

| Pemeriksaan | Hasil |
| --- | --- |
| Lint / typecheck | PASS, tanpa warning lint |
| Unit | 529/529 PASS (487 baseline + 42 baru) |
| SQL migration | Dieksekusi oleh PGlite; 12 tes budget Production PASS, termasuk Preview binding tetap |
| Regression source lama | Display Production gagal pada assertion false vs true sebelum implementasi; 9 penolakan tetap PASS |
| Build | PASS; 6 trace; audit 3 nilai credential pengganti / 567 file, nihil |
| Koleksi E2E | 63 tes ditemukan (62 baseline + 1 menu/history/isolation), bukan hasil eksekusi |
| UI browser lokal | NOT_RUN: executable Chromium tidak ada; unduhan Playwright gagal berupa arsip kosong/tidak valid. Tidak mengubah browser version/timeout/assertion untuk menutup gate |
| Supabase DB / full E2E / UI | CI dijadwalkan melalui PR; hasil belum tersedia pada pencatatan ini |

Tes provider menggunakan SDK dengan HTTP mock; tes SQL PGlite adalah database in-process. Keduanya tidak diklaim sebagai call model nyata atau hasil Supabase cloud. Tes DB baru menyiapkan scope hanya pada stack loopback yang kosong; menolak overwrite scope existing, menguji 25 reservasi paralel dari dua percakapan lalu jalur service → permit → SDK mock → DB budget/claim/finish untuk chart.

## CI penuh — PASS

Run [39453864429](https://github.com/Viqahh/ai-trading-mentor/actions/runs/39453864429) pada source `d70a7d5f86c475f59bffc43f01270753000850c8` selesai sukses pada 20 Oktober 2026. Lint/typecheck, unit **529/529**, Supabase DB lokal **100/100**, UI komponen dengan HTTP mock **14/14**, keyboard upload **3/3** konteks baru, dan browser E2E **63/63** PASS. Build PASS: enam trace sesuai dan audit bundle **2 nilai secret / 1196 file, nihil**. Artifact kegagalan dilewati karena tidak ada tes gagal.

Bukti lokal di atas tetap berlaku sebagai catatan sebelum CI; keterbatasan unduhan browser lokal ditutup oleh eksekusi Chromium aktual di CI. Stack Supabase CI bersifat lokal terisolasi dan provider menggunakan mock; hasil ini bukan bukti kesiapan resource Production atau call model nyata. Commit pencatatan hasil berikutnya hanya mengubah dokumentasi; hasil run ini merujuk tepat ke source d70a7d5.

## Tarif dan batas bukti

Diperiksa 20 Oktober, sumber primer: https://developers.openai.com/api/docs/pricing dan https://developers.openai.com/api/docs/models/gpt-6-sol . Standard short-context Luna input/output USD0.10/0.50 per juta token, Sol USD2/10; profil tetap Luna tutor + Sol observer, reasoning low, cap tutor 2400/observer 2000, maksimum input resmi 12000. Tidak mengklaim akses key Production sudah diuji.

https://developers.openai.com/api/docs/guides/token-counting mendokumentasikan COUNT, tetapi halaman yang dibaca tidak menyatakan tarifnya. Approval menyisihkan **USD0.024 per COUNT sebagai reservasi konservatif** (input ceiling Sol), bukan menyebutnya tarif publik/biaya terukur atau gratis. Hasil COUNT tetap cost unknown dan reservasinya tetap dihitung. Invoice provider bukan bukti yang tersedia di pekerjaan offline ini.

## Cloud dan urutan rilis

- Koneksi Supabase telah dipasang dan terkonfirmasi installed. Operasi proyek/SQL belum diekspos dalam toolset sesi aktif ini; tidak meminta pemasangan ulang. Belum membaca target baru, plan/cost, Auth, migrations/cron atau ledger cloud.
- Informasi team Vercel tersedia, tetapi respons yang diperoleh tidak memuat plan/billing. Belum membuat project/resource berbayar, menyalin credential, atau mengubah env Preview/Production.
- Setelah akses tersedia: verifikasi biaya provisioning dahulu, buat target Production terpisah, terapkan migrations additive dan periksa RLS/retensi/cron/Auth signup tertutup. Siapkan akun owner nyata dengan alur aman; jangan memalsukan verifikasi email atau mencatat consent atas nama owner.
- Buat scope OWNER-PRODUCTION disabled dengan owner_id nyata, batas 250/125/USD5 dan fase smoke. Aktivasi pertama menetapkan activated_at sekali dan expiry = activated_at + 14 hari; jangan memperpanjang dengan redeploy, mengganti fase atau menghapus ledger.
- Masukkan credential langsung ke environment server yang benar; set MENTOR_PRODUCTION_PROJECT_ID/OWNER_ID/SUPABASE_REF dan exact MENTOR_APP_ORIGIN. Jangan menggunakan ref/project Preview. Default flag tetap off.
- Stage exact build Production tanpa pengalihan domain dahulu; verifikasi target/trace/audit dan login owner. Owner mencatat consent di app. Aktifkan smoke di scope, lakukan pengujian terarah dalam cap, periksa isi sebelum unit berikutnya bila stop bergantung pada isi.
- Rencana nominal smoke: E17 ×5 dan E18 ×5 (20 HTTP bila primary), Guide + jawaban (4), Check (2), konsep teks (2), gambar satu panel (4), konfirmasi metadata (2) = 34 HTTP tanpa repair. Sebelum tiap flow tetap butuh ruang worst-case; stop saat error/isi kritis/batas budget, tanpa rerun otomatis. Maksimum tetap 40 HTTP/USD1, tidak menambah budget.
- Setelah smoke exact build diterima, ganti fase DB smoke → owner tanpa menghapus pengeluaran atau mengubah waktu; promosikan build yang diuji. Bila gagal, disabled scope langsung; pada rilis pertama belum ada deployment Production sehat untuk rollback, sehingga hentikan promosi/domain atau gunakan maintenance. Preview lama hanya pembanding.

Approval sudah ada; **aktivasi belum dilakukan dan USD5 belum dipakai oleh pekerjaan ini**. Public signup, undangan/SMTP, chart live/TA4, merek dan collapse persisten tetap di luar milestone owner ini.
