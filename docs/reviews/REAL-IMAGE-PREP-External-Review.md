# External review — persiapan chart nyata

**Source:** 4ec01626cedf7ee2c871c0852bc644445fa3228f\
**Reviewer:** Codex (AI), 15 Oktober 2026\
**Verdict:** REQUEST CHANGES sebelum approval/live dataset nyata. Dua temuan pada runner eval; bukan bukti insiden app/pilot.

## Yang sudah benar pada source

- Runner tetap memakai observeAndTeach; tidak ada pipeline kedua.
- Loader approval sintetis dan REAL_IMAGE_EVAL terpisah; template nyata belum aktif.
- Capture INVALID diblokir untuk set nyata; model/prompt tidak berubah.
- Commit tidak memuat perubahan ledger/approval aktif, deploy, atau migration.
- Rencana 12 unit / 46 GENERATE / 92 HTTP dan USD1.164 konsisten. COUNT USD0.0012 masih allowance, bukan tarif resmi.

Codex tidak mengulang suite 398 unit/11 DB yang dilaporkan Claude, tidak memeriksa cloud, dan tidak menjalankan API model.

## F1 — P1: gate menganggap truth malformed sudah dianotasi

Lokasi: evals/ta3.ts normalizeReal (129–139), realDatasetGate (153–166).

Kode memakai `annotated: f.truth !== null`. Akibatnya field truth yang hilang (undefined) maupun objek kosong lolos. TypeScript type annotation tidak memvalidasi JSON runtime. Normalisasi kemudian membuat default label kosong dan quality tidak lengkap.

Reproducer memakai file PNG sintetis valid 64×40 dengan hash cocok, status REVIEWED dan izin send/store true:

| Input | Hasil gate aktual | Seharusnya |
| --- | --- | --- |
| truth: null | TRUTH_MISSING | Tolak |
| Field truth tidak ada | [] | Tolak |
| truth: {} | [] | Tolak |
| Label truth tanpa region | [] | Tolak |
| REVIEWED tanpa reviewer/tanggal | [] | Tolak |
| Truth dan metadata uji lengkap | [] | Izinkan |

Gate belum menjamin “ground truth dan human review lengkap sebelum HTTP”. Ini bisa memboroskan call dengan dataset yang belum dapat dinilai.

**Perbaikan minimum:** validasi bentuk manifest nyata sebelum normalisasi menggunakan Zod yang sudah tersedia. Bedakan manifest draft yang sah tetapi NOT_READY dari manifest REVIEWED yang lengkap. Wajibkan field truth yang benar, quality valid, typed labels dengan text dan region valid, reviewer/tanggal serta field izin yang dijanjikan kontrak. Truth null/missing/{} tidak boleh dianggap anotasi selesai. Daftar label kosong boleh sah untuk kasus yang memang tidak terbaca, setelah review eksplisit; jangan mensyaratkan semua kasus memiliki harga.

R01 memerlukan target harga dan timeframe yang dapat dinilai; jangan memberi default kosong yang menyamarkan target hilang. Periksa uniqueness ID fixture dan dimensi/hash sesuai kontrak yang dipakai, tanpa menambah heuristik teks atau framework baru.

## F2 — P1: konfirmasi tidak menjaga jenis/target harga ground truth

Lokasi: evals/ta3.ts 411–422, khususnya `readable_price_labels.includes(price.text)`; autoChecks 444–455 juga memakai gabungan teks harga.

Contoh ground truth:
- PRICE_AXIS = "100";
- PRICE_TAG = "101.5";
- TIMEFRAME = "4h".

Observer tiruan mengembalikan PRICE_TAG "100" dan TIMEFRAME "4h". Nilai 100 memang tertulis pada sumbu, tetapi bukan tag harga. Runner tetap memilih dan mengonfirmasi label itu karena semua teks PRICE_AXIS/PRICE_TAG sudah digabung menjadi satu daftar.

| PRICE_TAG yang dibaca | Confirm dijalankan | Status unit | auto price errors |
| --- | --- | --- | --- |
| 101.5 (benar) | Ya | DONE | [] |
| 100 (sebenarnya PRICE_AXIS) | **Ya** | **DONE** | **[]** |
| 999 (tidak ada di truth) | Tidak | INCOMPLETE | ["999"] |

DONE tetap coverage, bukan PASS, tetapi fungsi sebelum confirm sudah mensimulasikan user mengonfirmasi target yang salah. Ini bertentangan dengan tujuan kualifikasi R01 dan klaim “target salah berhenti sebelum konfirmasi”.

**Perbaikan minimum:** pertahankan label truth bertipe saat mencocokkan target. PRICE_TAG tidak boleh cocok hanya karena nilainya ada pada PRICE_AXIS. Ikat pada target yang ditentukan manifest bila ada; jangan diam-diam berpindah ke sumbu bila target tag yang diwajibkan tidak terbaca. Cocokkan timeframe terhadap label bertipe TIMEFRAME. ID request tetap berasal dari observation aktif.

Region target juga perlu dinilai dengan kriteria yang dikunci sebelum live, karena spec mensyaratkan jenis/region benar. Boleh area umum/toleransi yang didokumentasikan; jangan mengklaim presisi piksel. Helper historis evals/observer-sol.ts sudah memisahkan kind dan region, tetapi geometrinya khusus fixture sintetis; jangan mengimpor geometri clear.png untuk chart nyata.

Truth tetap hanya pembanding sesudah pembacaan; jangan masukkan nilai/region ground truth ke prompt, COUNT, GENERATE atau repair.

## Metode dan batas reproducer Codex

Codex mengambil fungsi asli normalizeReal, realDatasetGate, fixtureImage, memoryIO, runUnit, autoChecks dan halts melalui AST TypeScript dari source commit di atas, lalu menjalankannya tanpa mengubah body fungsi.

- Gate dijalankan langsung pada manifest sementara dan PNG sintetis valid.
- Untuk memeriksa cabang confirm dalam runUnit, boundary observeAndTeach dan ImageSnapshot.parse di-stub; model tidak dipanggil.
- Kasus positif, null truth dan harga asing menjadi kontrol.
- Sembilan skenario dijalankan; dua mekanisme cacat di atas teramati.
- Ini tes unit terisolasi terhadap keputusan runner, bukan SDK fetch-mock, full pipeline, suite Mac, atau kualitas chart nyata.
- Tidak ada repo edit/push/deploy/cloud mutation/API model oleh Codex.

## Handoff Claude — satu batch koreksi offline

Perbaiki F1 dan F2 pada source terbaru dengan Ponytail full. Baca git status/HEAD/remote dan jaga perubahan owner. Jangan ulang fondasi TA3, membuka pilot, mengganti prompt/model, atau menjalankan API.

1. Tambahkan regression dengan manifest/PNG/ledger sementara:
   - null, missing, {} truth, quality/typed label/region yang malformed, dan REVIEWED tanpa reviewer/tanggal ditolak sebelum HTTP;
   - draft manifest yang sekarang dikirim tetap dapat didiagnosis dry-run sebagai ASSETS_MISSING/NOT_REVIEWED; jangan menggantinya dengan crash generik;
   - reviewed label kosong yang memang sah tetap diterima untuk negative case;
   - PRICE_TAG "100" ketika GT hanya mengizinkan 100 sebagai PRICE_AXIS ditolak sebelum confirm;
   - target tag hilang/tidak cocok, timeframe salah, region target salah ditolak sesuai kriteria yang ditetapkan;
   - target benar tetap mengirim ID dari observation dengan provenance penuh dan tanpa truth bocor.
2. Buktikan regression negatif gagal pada 4ec0162 dan lolos setelah fix. Jangan cukup membuktikan export baru belum ada.
3. Jaga default TA3/TA5, approval sintetis/nyata terpisah, policy metadata v2, ledger append-only, dan plan 46 GEN/92 HTTP.
4. Jalankan lint, typecheck, unit, build dan DB budget/pipeline yang relevan. DB/e2e lebih luas hanya bila jalur service/RPC/UI turut berubah. Tidak ada eval live.
5. Catat dua koreksi secara ringkas di D-62, spec REAL-IMAGE-PREP, STATUS dan WORK-NEXT. ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED tetap.
6. Verifikasi diff/whitespace/secret, commit/push tanpa force bila diizinkan workflow repo. Tidak deploy atau mengubah scope/env/approval/ledger.

Empat screenshot owner boleh disiapkan paralel dengan koreksi ini. Setelah fix dan dataset diperiksa manusia, baru satu approval live untuk seluruh antrean. Acceptance TA5 yang sudah diberikan tidak diminta ulang.

## Resolusi — 15 Oktober 2026, source a9003e9

**F1 dan F2: CLOSED offline** pada a9003e98d86062727d074215e74ef8e88e8993b2.

Codex membaca patch runner dan regression terbaru, kemudian menjalankan kembali fungsi asli yang diambil melalui AST, memakai Zod terpasang dan boundary pipeline yang di-stub. Sebelas pemeriksaan sesuai harapan:

- truth null, field truth hilang, objek kosong, label tanpa region, serta reviewer/tanggal hilang ditolak;
- manifest uji yang lengkap diterima;
- target PRICE_TAG 101.5 dengan timeframe 4h dan region benar dikonfirmasi;
- PRICE_TAG 100 (nilai sumbu), 999, region timeframe salah dan region null tidak dikonfirmasi.

Kasus tag 100 sekarang INCOMPLETE dengan CONFIRM SKIPPED dan auto-check PRICE_TAG:100, bukan DONE.

Kedua keputusan implementasi diterima dalam review ini:
- Key truth hilang boleh menjadi REAL_MANIFEST_INVALID; null tetap TRUTH_MISSING. Keduanya menolak sebelum HTTP.
- Target tanpa region tidak cukup terverifikasi dan tidak dikonfirmasi. Batas pusat region dalam kotak truth ±0.05 merupakan kriteria area kasar yang sudah dinyatakan, bukan ukuran akurasi piksel.

Ini review AI dan verifikasi unit runner terisolasi. Codex tidak mengulang 400 unit/11 DB/build milik Claude, tidak menjalankan SDK/model nyata, tidak memeriksa cloud atau mengubah repo/deploy/approval/ledger.

**Satu antrean berikutnya:** empat screenshot asli → hash/re-encode/derivasi → draft anotasi dan review manusia atas truth/izin → satu approval live konkret setelah dataset dibekukan. Tidak ada perubahan kriteria setelah melihat hasil live. Status dataset tetap ASSETS_MISSING / NOT_REVIEWED / NOT_APPROVED.
