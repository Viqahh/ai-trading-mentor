# Urutan kerja — TA1 menuju TA2
Updated: 6 Oktober 2026 · D-43 · basis kode/layout: bea8f99; verifikasi Mac: ca026b2

Dokumen ini adalah handoff singkat. PRD, kontrak, dan spec fase tetap menjadi otoritas. Jangan mengulang setup atau checks hanya karena sesi baru dimulai.

## 1. Kondisi saat ini
| Area | Kondisi dan arti |
| --- | --- |
| TA1 engineering | Gate A PASS; Supabase lokal/Docker telah bekerja pada run Mac 6 Okt |
| Konfigurasi yang akan diuji | ta1-p3 / gemini-3.5-flash / cap 2.400 / thinking low / fallback false |
| Evaluasi konfigurasi baru | 0/43 tahap teramati; belum ada output ta1-p3 |
| Bukti lama | ta1-p2: 19/43 tahap dari run penuh menghasilkan output; review manusia PENDING |
| Budget pemilik | Total 86 call, terpakai 64, sisa 22; reset provider tidak menambah budget ini |
| Materi | 20 draft, tidak approved; tidak boleh disebut kurikulum terkurasi |
| UAT TA1 | U01–U10 selesai oleh Claude agent; bug terbukti sudah diperbaiki, D-39 e2e 18/18 + 6/6 pengulangan pada Mac (Chromium); Safari belum teruji |
| TA2 | Review kontrak spec selesai (D-38); renderer lightweight-charts 5.2.1 dipilih D-40; kandidat data nyata tersedia D-41; audit/perbaikan D-42 diterima sebagai review eksternal development D-43; fixture dependency selesai, runtime belum dimulai |

Model/cap di atas adalah kandidat eval; default aplikasi tetap gemini-3.8-flash dan cap 1.200. Jangan mengubah default atau mengaktifkan fallback berdasarkan subset eval.

## 2. Kerjakan dalam urutan ini
| Urutan | Pekerjaan | Hasil yang wajib ada | Syarat berhenti |
| --- | --- | --- | --- |
| A — DONE | Audit dan selaraskan status/dokumen | Status terbaru + bukti lama dibedakan dari hasil baru | Selesai dalam D-37; tidak perlu ulang lint/build untuk dokumen |
| B — DONE, pada Mac | UAT terarah memakai provider tiruan, mengikuti TA1-UAT | Hasil per langkah, viewport, reviewer/tanggal, bug konkret jika ada | Selesai pada cbc22ea; tidak mengulang seluruh UAT tanpa perubahan yang memerlukannya |
| C — DONE | Review spec persiapan TA2 | Kontrak, fixture yang dibutuhkan, tugas berurutan dan acceptance criteria | Review kontrak selesai D-38; renderer dipilih D-40; data/reviewer fixture development selesai D-43; implementasi saat owner meminta fase TA2 |
| D — setelah kuota pulih | Eval E02 + E05 pada konfigurasi beku | Maksimal 12 call; laporan dan lembar review | 429/503 mengikuti stop runner; tidak ada rerun otomatis |
| E — setelah D | Review manusia output RSI/leverage | Temuan isi jawaban dan rubric, bukan hanya schema VALID | Bila ada masalah, perbaiki akar masalah sebelum call berikut |
| F — sesudah review | Rencanakan sisa coverage/budget | Ledger aktual + daftar kasus p3 yang belum tercakup | Tidak menambah approval, menyatukan run, atau menutup Gate B diam-diam |
| G — saat implementasi TA2 diminta | Jalankan spec TA2 sesuai dependency | Engineering chart terikat snapshot, lalu eval chart tersendiri | Tidak ada image/host/multi-chart dalam TA2 |

B dan C sudah selesai tanpa Gemini. UAT baru harus dijalankan di lingkungan app + Supabase lokal yang benar-benar tersedia; audit dokumen bukan browser UAT.

## 3. Cara menjalankan UAT tanpa Gemini
Pada Mac, dari repo ini:
```bash
git status --short
git pull --ff-only origin feat/ta1-text-mentor
npm run db:start
MENTOR_TEST_PROVIDER=1 GEMINI_API_KEY= MENTOR_FALLBACK_ENABLED=false MENTOR_DAILY_TURN_LIMIT=10000 npm run dev -- --hostname 127.0.0.1 --port 3000
```
Jika working tree tidak bersih, selesaikan perubahan lokal sebelum pull; jangan stash/reset diam-diam. Jika port 3000 sedang dipakai proyek lain, gunakan port kosong untuk mentor. Jangan hentikan VSignal.

Buka http://127.0.0.1:3000. Pastikan banner **TEST PROVIDER · bukan AI nyata** muncul sebelum mengirim pesan. Login memakai user dev di .env.example. Key kosong dan limit dev tinggi hanya untuk proses provider tiruan ini; .env.local/default aplikasi tidak diubah. Limit lokal user dev berbeda dari quota Gemini. Tidak menjalankan db:reset rutin dan tidak menghapus percakapan existing. Gunakan percakapan/akun dev terpisah bila membutuhkan pengujian hapus.

## 4. Eval berikutnya: preflight dan live adalah dua langkah berbeda
Jalankan hanya setelah provider quota pulih, bukan sekarang. Baca ledger ulang sebelum mulai; sisa harus minimal 12. Jadwal konservatif yang sudah dibahas: 7 Oktober 2026 setelah 15.00 Asia/Kuala_Lumpur; ini bukan jaminan kapasitas provider.

```bash
MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_CASES=E02,E05 EVAL_MAX_CALLS=12 EVAL_RPM=5 EVAL_MODE=preflight npx vitest run evals/ta1.eval.ts --silent=false
```

Preflight saat ini menghitung planned_max_calls seluruh E01–E11 (86), walau EVAL_CASES diset; angka itu bukan jumlah yang akan dikirim untuk subset. E02 = 5 tahap, E05 = 1 tahap; worst-case subset = 12 call termasuk repair. READY berarti prerequisites lolos, bukan kualitas model atau kuota provider telah diverifikasi.

Jika READY dan quota telah pulih:
```bash
MENTOR_PRIMARY_MODEL=gemini-3.5-flash MENTOR_MAX_OUTPUT_TOKENS=2400 MENTOR_FALLBACK_ENABLED=false EVAL_CASES=E02,E05 EVAL_MAX_CALLS=12 EVAL_RPM=5 EVAL_MODE=live npx vitest run evals/ta1.eval.ts --silent=false
```

Satu invocation saja. Jangan menghapus EVAL_CASES lalu menjalankan seluruh suite dengan sisa 22 call. Subset COMPLETE tetap bukan kelulusan seluruh Gate B. Review hasil sebelum memutuskan pemakaian call tersisa; jangan mengisi reviewer manusia dengan nama agent.

## 5. Cara melanjutkan Claude
Langkah B dan C selesai. Setelah compact, baca STATUS dan dokumen ini; jangan mengulang UAT atau menjalankan START-HERE. Pull fast-forward hanya bila working tree bersih. Preview TA1 boleh dijalankan dengan provider tiruan memakai §3; ini tidak perlu Gemini dan bukan uji kualitas AI.

Langkah berikutnya D: hanya setelah kuota pulih, jalankan subset E02/E05 sesuai §4, satu kali dengan maksimum 12 call, lalu berhenti untuk review output. Jangan mengubah approval/ledger secara manual, model default atau fallback. Tanpa kuota, belum ada run live yang perlu dijalankan. Renderer dipilih; kandidat data/expected facts sudah ada di TA2 §3.2 dan review agent D-42 diterima untuk development D-43. Dependency fixture selesai; jangan meminta owner review ulang, membuat data/reviewer fiktif atau memulai kode TA2 tanpa fase itu diminta.

Jika ditemukan bug baru yang bisa direproduksi ketika preview, perbaiki secara terarah dan catat buktinya. Commit/push hasil nyata ke branch kerja yang sama; jangan merge/deploy atau menyentuh VSignal.

## 6. Pekerjaan offline yang sudah ditutup / kebutuhan TA2
D-39 verifikasi Chromium selesai pada ca026b2; tidak mengulang seluruh UAT atau memperbaiki catatan kosmetik tanpa kebutuhan. Dev server mentor dihentikan oleh run itu, sehingga localhost perlu start ulang bila ingin preview. Safari belum diverifikasi; ini dicatat, bukan dianggap PASS.
D-41 menyiapkan data konkret: `fixtures/ta2/weth-usdc-uniswap-v2-20260512/` berisi CSV 502 swap, 16 candle historis 1h, manifest/SHA, verifier, preview dan checklist review. Published license Chainticks CC BY 4.0 sudah diperiksa. D-42 audit independen selesai dan reference diganti ke open 08:00 = 2292.45439017 (reference 2290 semula berasal dari dust). Verifier diperbaiki; semua event/candle tetap utuh. Lihat AGENT-REVIEW.md untuk bukti dan batas execution-ratio chart. Owner menerima review eksternal Codex untuk development pada D-43: APPROVED_FOR_DEVELOPMENT. Tidak perlu mencari dataset lain atau meminta owner melakukan review fixture lagi; reviewer tercatat AGENT dan batas execution ratio tetap berlaku. Pemeriksaan offline berikut tidak butuh Docker/Gemini:
```bash
python3 fixtures/ta2/weth-usdc-uniswap-v2-20260512/verify.py
python3 fixtures/ta2/weth-usdc-uniswap-v2-20260512/review_checks.py
```
Fixture sudah dapat dipakai sebagai baseline katalog lokal pada implementasi TA2 yang diminta owner. runtime_enabled=false karena runtime TA2 belum dibuat, bukan blocker reviewer. Status/identitas/scope review eksternal ada pada REVIEW.md dan manifest. Pair contoh WETH/USDC harus jujur, bukan diberi label BTCUSDT. Sumber exchange komersial lain tetap memerlukan hak yang cocok. Approval TA1 sintetis dan sisa budget 22 call tidak mengizinkan eval chart.
Claude tidak perlu mengulang research yang sudah dicatat. Sumber/reviewer fixture development sudah tersedia. Saat owner meminta TA2, mulai langkah implementasi §8 TA2 tanpa mengulang research/review fixture yang sudah ditutup. Sampai itu, kode TA2 belum dimulai; step D/E eval text tetap menunggu quota dan memakai batas yang sudah disepakati.
