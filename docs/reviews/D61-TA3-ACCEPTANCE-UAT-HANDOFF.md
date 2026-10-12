# D-61 — satu handoff penutupan acceptance dan mini-UAT

Status awal: eval text dan gambar selesai; review eksternal diterima. Ini milestone berikutnya untuk Claude, **tanpa API live**. Tidak mengubah approval, ledger, model, prompt, atau default aplikasi.

## Prompt siap kirim ke Claude

Lanjutkan satu milestone penutupan acceptance dan mini-UAT lokal, bukan eval ulang. Baca STATUS, WORK-NEXT dan review Codex terbaru setelah fast-forward non-force. Jika working tree owner tidak bersih atau ada perubahan lebih baru, pertahankan dan baca dahulu; jangan menimpa.

### 1. Bekukan hasil eval yang sudah selesai

- Text ta2-p6:46 slot wajib, review berskor Codex sudah ada di D61-GATE-B-CODEX-SCORED-REVIEW.md. Jangan membuka kembali E07 atau Gemini.
- Gambar:24 slot wajib diterima AI; baca D61-TA3-CODEX-SCORED-REVIEW.md, yang berisi skor dan output final per slot. Gunakan12 cap 1500 +12 cap 2000 sesuai indeks. CLEAR sourcep4 tetapp4; jangan mengklaim semuanya satu config atau semua2000.
- Ledger368/424 HTTP; generationUSD 0.4932131, committedUSD 0.7104131/USD 2.50. Tidak ada request COUNT maupun GENERATE pada milestone ini.
- Formal human acceptance masih PENDING. Jangan mengisi reviewer/tanggal/skor manusia atau PASS atas nama viqah. Review AI yang sudah lengkap boleh menjadi bahan review owner, bukan tanda tangannya.

### 2. Siapkan sesi owner di web yang benar-benar dapat dipakai

Pakai app dan provider tiruan yang sudah ada, fixture sintetis reviewed, Supabase lokal existing tanpa reset. Sebelum menjalankan, pastikan konfigurasi hanya memakai provider tiruan dan tidak dapat menghubungi OpenAI/Gemini. Jangan gunakan key nyata atau mengganti default/env persisten. Aktifkan image hanya pada proses dev/test lokal untuk sesi ini, bukan produksi. Pakai Origin sesuai host/port yang benar. Identifikasi proses mentor yang terkait; jangan mengganggu VSignal/Docker atau server owner lain.

Jika app lokal telah berjalan dan siap, pakai itu. Tidak perlu membangun harness, library, provider, framework, halaman dashboard acceptance, atau suite eval baru. Tidak perlu menjalankan ulang seluruh343unit/65DB/31e2e yang sudah hijau untuk perubahan docs saja.

Berikan URL lokal yang dapat dibuka owner dan panduan pendek. Siapkan screenshot/hasil contoh seperlunya, tetapi tindakan owner tetap belum diperiksa sampai owner mencobanya. Sesi minimal:

| Alur | Yang owner cek |
| --- | --- |
| Upload/preview/remove | Gambar terlihat sebelum kirim; belum dianalisis; remove dan fokus keyboard bekerja |
| Kirim/angka/konfirmasi | Bukan data live; taksiran angka tidak tampil sebagai fakta; angka harga baru dipakai setelah label dikonfirmasi |
| Metadata UNKNOWN | Konflik tampil satu kali; UNKNOWN tidak memakai klaim awal sebagai identitas |
| Refresh/retry/riwayat | Thumbnail dan konteks pulih; retry memakai input asli; tidak mendapat konflik palsu |
| Buram/bukan chart/file buruk | Limitasi atau penolakan jelas, tidak memaksa analisis trading |
| Mobile/keyboard/zoom | Composer tetap dapat dipakai; label tidak menutup chat; fokus dan tombol jelas; zoom200% tidak memotong kontrol |

Gunakan Safari owner bila tersedia; jika tidak, tulis NOT_CHECKED, bukanPASS. Browser/mobile/zoom nyata dan kecocokan desain Figma yang belum ditinjau tetap ditandai terbuka. Tidak perlu menambah call AI untuk demo UI dengan mock.

### 3. Dokumentasikan keputusan tanpa mengarang

Buat satu catatan acceptance/UAT yang mencatat source review, seluruh24 slot utama, status ownerreview, alur yang benar-benar dicoba, masalah nyata, dan scope keputusan. Tiga slot supplemental bersifat opsional; kegagalan historis tetap arsip dan tidak perlu diterima ulang. Tautkan lembar human text dan gambar yang sudah ada; jangan membuat owner menyalin hasil mentah dari puluhan file.

Bila owner sudah membaca hasil dan menyampaikan acceptance eksplisit, catat kata-kata keputusan itu dengan reviewer/tanggal yang nyata. Jika owner menerima/adopsi skor per-unit AI setelah review, atribusikan jelas ke owner yang menerima, sambil menjaga review AI asli. Jika belum, tetapPENDING. Jangan mengganti kewajiban review manusia dengan notifikasi atau persetujuan otomatis.

Jika ditemukan bug UI nyata, reproduksi lalu perbaiki minimal; test hanya jalur yang berubah. Source prompt/model/validator tidak diubah untuk merapikan tampilan. Finding kualitas baru dicatat dan di-scope sebelum slice berbayar; jangan rerun suite penuh.

### 4. Tutup milestone secara jujur

Update STATUS, WORK-NEXT, checklist fase dan acceptance evidence dengan satu antrean aktif. Pisahkan:engineering, AIreview, human acceptance, mini-UAT, pilot/deploy. GateB/gambar hanya dapat ditandaiPASS setelah syarat manusia yang tertulis benar-benar terpenuhi. Text/image review ini tidak otomatis menutup gate kualitas chart historis TA2, menyetujui materi draft, data gambar user nyata, aktivasi image produksi, atau deploy.

Commit/push non-force hanya perubahan yang diperlukan. Laporkan yang sudah dicoba, yang belum, keputusan owner, dan URL/screenshot yang siap dilihat. Akhiri dengan satu langkah konkret. Tidak ada API live, approval amendment, billing change, DB reset, restartDocker, merge atau deploy di milestone ini.

## Keputusan owner yang masih kosong

- Acceptance text: PENDING.
- Acceptance gambar24 slot dengan dua cap resource: PENDING.
- Mini-UAT owner: NOT_RUN pada checkpoint ini.
- Pilot, gambar user nyata, produksi/deploy: tidak termasuk milestone ini.

Handoff ini menyuruh menyiapkan dan menjalankan pekerjaan lokal yang dapat direview. Ia tidak merekam keputusan manusia yang belum diberikan.
