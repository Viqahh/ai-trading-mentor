# TA1 — UAT terarah tanpa API
Updated: 6 Oktober 2026 · D-37 · audit basis fc5b4f7 · hasil UAT 6 Okt (sesi 1 + 2)
Status: **UAT BROWSER SELESAI 6 Okt 2026 — U01–U10 hasil nyata**: U01–U07 PASS, U08 FAIL→FIXED, U09 FAIL→FIXED, U10 PASS. Sesi 1 basis e241aff (17.10 +08), hasil commit 634d7e9 (17.34 +08); sesi 2 mulai 18.40 +08 dari basis 634d7e9, hasil di commit sesudahnya (lihat git log). Pelaksana: Claude (agent) via browser pane + Playwright, bukan reviewer manusia; macOS 26.5.1, Chrome 152; provider tiruan, tanpa Gemini. Versi sebelumnya menulis "7 Okt" — keliru; timestamp commit/sistem menunjukkan 6 Okt.

## 1. Tujuan dan bukti yang sudah ada
Uji kenyamanan alur dan gap manual, bukan mengulang benchmark kualitas mentor. Test provider menghasilkan jawaban tiruan; ia tidak membuktikan ketepatan RSI/leverage, intent model nyata, atau kelulusan Gate B.

Bukti di repo/STATUS:
- D-34: test:db 25/25, e2e 16/16; browser manual login, Guide, Cancel/polling, retry maksimum dua attempt, refresh, isolasi A/B.
- D-36: unit 90, test:db 25/25, lint/typecheck/build/dry-run PASS. e2e D-34 tidak diulang karena perubahan provider prompt/cap/runner.
- Review Codex atas D-36: unit 90, typecheck dan dry-run PASS independen; DB/e2e tidak dijalankan di workspace review.
- Sesi D-37 hanya mengaudit evidence dan source. Tidak ada Docker executable/database lokal pada workspace review; tidak mengaku membuka aplikasi Mac.

Tidak ada bug UI baru yang dinyatakan terbukti dalam audit ini. Daftar di bawah adalah gap yang perlu diperiksa, bukan daftar bug.

## 2. Persiapan
Ikuti WORK-NEXT §3; gunakan banner test provider dan akun dev. Catat commit, OS/browser, viewport, tanggal dan pelaksana saat benar-benar menjalankan.
Jangan db:reset hanya untuk UAT. Test hapus memakai conversation disposable; jangan menghapus history yang ingin dipertahankan.

## 3. Audit cakupan lama
| Area | Bukti yang sudah tersedia | Gap pemeriksaan baru |
| --- | --- | --- |
| Custom Rules | e2e Escape/keep editing, 0 PUT pada Lanjut edit, invalid instruction, save/refresh, reset+save, focus kembali | Reset tanpa Save lalu discard; draft tetap saat save gagal; urutan keyboard seluruh drawer |
| Guide | e2e satu pertanyaan → assessment → langkah 2 → Jelaskan saja, refresh; unit/DB suspend/resume/exit | Kenyamanan perpindahan topik lalu resume/exit di browser |
| Practice / Check | unit/state/DB; e2e Check kosong meminta alasan | Practice → jawaban → feedback/selesai; Check dengan reasoning di browser |
| Cancel/retry | e2e delay 400 ms dan hasil tanpa reload; unit polling error/limit; manual attempt_count=2 | Reload ketika masih PENDING; alert polling gagal dapat dipulihkan |
| History/ownership | e2e restore history dan B GET A=404; manual GET/POST/DELETE A ditolak untuk B | Perilaku delete disposable dan UI setelah delete; daftar >100 pesan hanya bila requirement diwujudkan |
| Layout | e2e 4 viewport: no horizontal overflow, controls ≥44px | Pesan panjang + drawer panjang + zoom 200%; readability/focus dan composer benar-benar nyaman |

e2e viewport hanya memeriksa overflow/ukuran dan composer dapat discroll ke viewport; itu belum membuktikan input selalu mudah dicapai. Tampilan kecil sekarang memakai layout bertumpuk (CSS), sedangkan UX-SPEC meminta drawer/sheet. Catat ketidaksesuaian ini saat UAT; jangan mark UX fidelity lengkap tanpa keputusan/perbaikan.

## 4. Jalankan gap ini berurutan
Semua hasil awal NOT_RUN. Isi PASS/FAIL/BLOCKED setelah langkah dilakukan; sertakan apa yang terlihat, bukan hanya “sudah dicek”.

| ID | Langkah konkret | Expected | Status |
| --- | --- | --- | --- |
| U01 | Buka mentor dengan test provider; login akun A; refresh | Banner test jelas, workspace/prefs siap, history tetap | PASS — banner TEST PROVIDER tampil; workspace/prefs siap; pesan UAT-U01 tetap setelah refresh. Gap: conversation dipilih via localStorage per origin/browser; port/browser lain atau ganti user di browser yang sama membuka conversation baru (history lama tidak terlihat, data tidak hilang). Dicatat, tidak diperbaiki. |
| U02 | Ubah style; Reset default; Batal → Buang; buka lagi | Config tersimpan lama tetap; Reset belum menyimpan sebelum Save | PASS — baseline Teknis rev1; Sederhana → Reset → Batal → Buang: server tetap rev1 Teknis, buka lagi Teknis, PUT=1 (baseline saja), focus kembali ke Custom Rules. |
| U03 | Simulasikan satu kegagalan PUT preferences di browser test; Save lalu ulangi | Error jelas, draft tidak hilang, retry simpan revision valid; tidak ada Gemini call | PASS — PUT pertama di-mock 500: alert "Simulasi gagal (UAT)", draft Sederhana tetap, Simpan aktif; Save ulang → rev2 simple. Tanpa Gemini. |
| U04 | Guide Me → jawab → tanyakan topik trading lain → Lanjutkan panduan → Keluar | Topik baru tidak dinilai sebagai jawaban; pending asli dapat dilanjutkan; exit jelas | PASS — Langkah 1 → jawaban dinilai "Sebagian tepat" → Langkah 2; topik lain dijawab tanpa assessment, tombol "Lanjutkan panduan (langkah 2)"; resume mengembalikan langkah 2; Keluar jelas. Kosmetik: pesan deterministik berlabel "Penjelasan umum · bukan materi terkurasi" (dicatat). |
| U05 | Practice → jawab → lihat feedback; Check kosong lalu beri reasoning | Satu soal, assessment terlihat; Check meminta alasan sebelum menilai | PASS — Practice satu soal → "Sebagian tepat", selesai; Check kosong meminta analisis, reasoning dinilai. |
| U06 | Kirim “[slow] apa itu margin?”; Cancel setelah request terkirim; refresh saat masih PENDING | Tidak ada duplikasi; polling menampilkan hasil server atau batas/error jujur | PASS — Cancel 400 ms + reload saat PENDING: "Sedang diproses…" lalu hasil muncul via polling; DB 1 turn COMPLETED/1, tanpa duplikasi. |
| U07 | Simulasikan GET conversation gagal selama polling lalu pulihkan | Fetch dihitung dalam batas yang sama; alert + Muat ulang status berfungsi | PASS — (a) 3 GET gagal lalu pulih → hasil tampil; (b) GET selalu gagal → 31 load (1 + 30 polling, ~60 s) lalu alert "Gagal memperbarui status pesan" + Muat ulang status; setelah dipulihkan 1 GET OK, hasil tampil, alert/notice hilang. |
| U08 | Pakai history panjang yang sudah ada; inspeksi desktop dan 390×844; zoom 200%; buka drawer | Tidak ada teks terpotong, input/aksi dapat dicapai, scroll/focus nyaman; mismatch drawer mobile dicatat | FAIL → FIXED (3 bug). (1) Sesi 1, 390×844: auto-scroll menggulir seluruh halaman 3.394 px dan textarea di luar layar (top 916 > 844). Fix: scroll hanya pane percakapan; panel <1024 px = 100dvh (min 520). Sesudah fix: composer terlihat, percakapan 377 px, tanpa overflow; 1440×900 conv 372 px. Checkbox drawer menyusut → flex-shrink:0 (semua 20 px). (2) Sesi 2, regression e2e 390×844 (6 turn history → `[very-slow][long]` → reload saat PENDING → polling): PENDING→COMPLETED tidak mengubah turns.length/busy sehingga pane tidak ikut turun (scrollTop 1170, scrollHeight 1547→2517, akhir jawaban di luar pane). Fix: dependency scroll = status semua turn. Test gagal dengan dependency lama, lolos dengan fix (8/8 repeat). (3) Sesi 2, flakiness test yang sama: React StrictMode (dev) menjalankan efek init dua kali → dua conversation dibuat; localStorage bisa menyimpan B sementara UI mengirim turn ke A, sehingga setelah reload history tampak hilang (DB: conversation tersimpan 0 turn). Hanya dev; fix: hanya run efek yang masih aktif yang memilih conversation. Sisa conversation kosong dari race lama tetap di DB lokal (data test). Bukti regression: page scrollY tidak berubah selama polling, composer di viewport, pane di dasar, "AKHIR JAWABAN PANJANG" terlihat — test tidak menggulir halaman setelah reload. Catatan: offset halaman 368 px berasal dari auto-scroll aksi Playwright + restorasi reload; pada scrollY 0 di 390×844 placeholder chart (±368 px) berada di atas panel sehingga composer di bawah fold (bagian dari mismatch layout bertumpuk). 720×450 adalah **simulasi viewport** untuk zoom 200% (panel 520, conv 168, composer terjangkau dengan scroll 6 px), **bukan bukti zoom browser 200%**; zoom browser nyata belum diuji. Mismatch: <1024 tetap layout bertumpuk, bukan drawer/sheet UX-SPEC. 1024×768: conv hanya 240 px (usability, dicatat). |
| U09 | Tab/Shift-Tab seluruh drawer; Escape; keep edit/discard; kembali ke trigger | Focus tetap di dialog, order masuk akal, focus kembali, tidak menyimpan tanpa niat | FAIL → FIXED. Keyboard nyata (Enter, Tab, Shift-Tab, Space, Escape) di 1440×900. Tab (sesi 1) dan Shift-Tab (sesi 2, 19 langkah) berputar di dalam dialog: dialog → Seimbang/Ringkas… → checkbox → Batal/Reset → textarea → topik → dialog; tidak pernah keluar. Simpan dilewati saat tidak dirty (disabled). Escape pada draft dirty → konfirmasi "Buang perubahan…", focus di Lanjut edit. **Bug:** Lanjut edit di-unmount saat baris aksi kembali → focus jatuh ke BODY (di luar dialog). Fix: focus pindah ke Simpan; e2e Custom Rules kini assert Simpan focused. Sesudah fix: Lanjut edit → focus Simpan, dialog tetap terbuka; Escape → Shift-Tab ke Buang → Enter: dialog tertutup, focus kembali ke Custom Rules, PUT=0, revision tetap 4, config sama. |
| U10 | Hapus satu conversation disposable lewat API authenticated bila UI belum menyediakan kontrol | Delete benar, setelah reload mendapat conversation baru; tidak merusak conversation lain; ketiadaan tombol delete dicatat sebagai gap UX | PASS — akun dev A, sesi browser login. Conversation disposable 380bff66… dibuat via POST + 1 turn tiruan "UAT-U10 disposable…" (COMPLETED), dipilih lewat localStorage dan tampil setelah reload. DELETE (same-origin fetch) → 200 `{"deleted":true}`; GET → 404; DB: 0 conversation, 0 turn. Reload → UI membuat conversation baru 7fae2120… (welcome, tanpa alert). Conversation lain 451a68b2… tetap 14 turn, state_version 14 sebelum/sesudah. localStorage dikembalikan ke 451a68b2…. Gap UX: tidak ada tombol hapus di UI. |

Sesi 2 menambah marker provider tiruan `[long]` (±360 kata) dan `[very-slow]` (5 s) untuk regression U08, serta `MENTOR_DAILY_TURN_LIMIT=10000` hanya pada env webServer Playwright dan dev server UAT (batas harian lokal user dev A sudah habis oleh run hari itu; batas harian tetap diuji di tests/db). Bukan perubahan prompt/model/cap.

Untuk U03/U07 gunakan routing/mock network pada Playwright atau browser test, bukan mematikan Supabase/VSignal. Jangan mengubah source aplikasi untuk memalsukan PASS. Jika U08 membutuhkan history panjang, gunakan provider tiruan pada conversation disposable; data itu tetap dilabel test.

## 5. Bug dan exit criteria
Format temuan: ID UAT; commit; viewport; langkah; expected/actual; screenshot/log tanpa secret; severity; root cause; fix commit; check yang membuktikan perbaikan.

- Critical: ownership leak, duplikasi/data hilang, output invalid muncul → perbaiki sebelum gate terkait diteruskan.
- Functional: Save/Cancel/Reset/Guide/retry macet → fix terarah, relevant unit/DB/e2e.
- Usability: composer tersembunyi, focus salah, drawer tidak dapat dibaca → fix UI/CSS, relevant browser check.
- Cosmetic: di luar requirement inti → catat, tidak otomatis redesign.

Selesai bila seluruh U01–U10 memiliki hasil nyata atau blocker spesifik, tidak ada critical/function defect terbuka, dan STATUS berisi pelaksana/tanggal/commit bukti. Tidak perlu menambah abstraksi, framework test, atau 3-tester pilot; pilot PRD tetap gate terpisah.
