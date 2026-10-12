# Satu handoff — koreksi TA3 dan eval dengan qualification gate

Copy prompt below to Claude. Its live section includes a proposed owner authorization; use it only if you accept the stated 400 HTTP / USD1 total limit. Codex has not amended approval or sent an API request.

```text
Lanjutkan satu milestone TA3 sampai review hasil; jangan buka kembali Gate B text atau antrean Gemini.

Baca docs/reviews/D61-TA3-IMAGE-CODEX-REVIEW.md, STATUS, WORK-NEXT dan ledger terbaru. Baseline laporan 08281f11: 23/24 DONE, cropped INCOMPLETE, false OCR label pada 13 unit. Sinkronkan hanya bila working tree bersih, hormati perubahan owner.

A. Offline dulu, perubahan minimal:
1. Di call records generate(), simpan validation_errors yang disanitasi/dibatasi untuk primary/repair yang INVALID. Teruskan lewat trace/service, unit evidence, laporan dan review sheet. Jangan simpan raw invalid output, prompt, key atau bytes. Public error tetap generik. Tulis regression primary + repair dan sanitizer; buktikan baseline gagal.
2. Observer: transkripsi hanya label yang benar-benar terlihat. Larang interpolasi sumbu, penyelesaian deret angka atau rekonstruksi label tertutup. Kalau tidak terbaca, omit dan catat uncertainty. Deskripsi/uncertainty bahasa Indonesia; readable_labels tetap teks asli. Bump observer dari ta3-o1. Jangan hardcode 2260, memasukkan ground truth ke prompt/repair atau menambah OCR framework.
3. Tutor gambar: UNKNOWN mengalahkan klaim metadata asal, tidak dianggap timeframe pilihan. Lanjutkan penjelasan gambar dengan identitas belum diketahui dan maksimal satu follow-up. Untuk chart lama, gunakan “pada cuplikan”, bedakan waktu gambar dari upload dan tolak kesimpulan pasar live. Bump tutor image dari ta3-p3.
4. Selaraskan spec E24 per tahap: observer menyalin tanggal terlihat sebagai label unconfirmed; tutor memberi konteks historis/ketidakpastian tanpa menyatakan market_time terkonfirmasi. Jangan melonggarkan provenance harga, whitelist tahun atau menganggap OTHER label sebagai harga. Selaraskan E22 agar satu klarifikasi membantu memperoleh gambar terbaca/metadata; dokumentasikan perubahan ekspektasi secara terbuka, jangan mengubah verdict historis menjadi PASS.
5. Pastikan prompt text ta2-p6 byte-identik dan cache/resume memakai identitas baru. Tambahkan tests relevan, jalankan lint/typecheck/unit/build serta DB/e2e yang relevan karena generate/service ikut berubah. Tidak perlu eval text live. Commit dan push tanpa force sesudah checks.

B. Approval live untuk milestone ini:
Saya mengizinkan amandemen OPENAI_EVAL menjadi maksimal 400 HTTP TOTAL dan USD1 TOTAL, ledger tidak direset. Hanya 24 unit sintetis yang sudah REVIEWED, gpt-6-luna, COUNT resmi sebelum GENERATE, allowance COUNT dan plafon input yang telah disetujui tetap. Tidak mengizinkan model lain, fallback, billing/config default, data user nyata, deploy atau aktivasi fitur.
Hitung ulang ledger dan rencana. Acuan sekarang 232 HTTP terpakai; full new identity maksimal 168 HTTP. Kalau cap/biaya tidak cukup atau preflight menolak, berhenti dengan alasan konkret.

C. Jalankan otomatis dalam satu antrean:
1. Preflight, lalu T3-CLEAR#1 pada identitas baru, maks 3 generation / 6 HTTP. Ini bagian dari 24 unit, bukan smoke tambahan.
2. Baca observer dan tutor sebelum melanjutkan. Semua label harga harus benar-benar tampak di fixture, tanpa angka yang diinterpolasi; deskripsi Indonesia; masking/provenance tetap benar; tutor VALID. Ground truth hanya untuk penilaian setelah respons, bukan input model.
3. Kalau qualification gagal, STOP. Jangan lanjut 23 unit, otomatis mengganti model, bump prompt lagi atau mengulang request. Tampilkan bukti/alasan sehingga langkah berikutnya menarget akar masalah.
4. Kalau lolos, teruskan 23 unit tersisa dengan selector/preflight/budget yang benar. Jangan ulang CLEAR, text atau DONE identitas sama. Tidak perlu bertanya lagi per kasus.
5. STOP seluruh batch bila provider error, model mismatch, budget refusal, label harga tidak tergambar, atau OUTPUT_INVALID tetap setelah satu repair. Simpan bukti per unit sebelum lanjut; kegagalan validator harus memuat validation_errors. Tidak ada retry/rerun otomatis.

D. Tutup milestone:
Review observer+tutor per unit terhadap ground truth/must/must_not; coverage DONE jangan disamakan dengan kualitas. Laporkan error/grounding/must yang gagal apa adanya. Update STATUS, WORK-NEXT, addendum D-61, checklist TA3, indeks bukti dan lembar review. Simpan laporan historis. Human review tetap PENDING; jangan isi identitas manusia atau otomatis PASS. MENTOR_IMAGE_ENABLED tetap false. Commit/push hasil tanpa force dan laporkan satu antrean berikutnya yang konkret.
```
