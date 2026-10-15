# Review independen implementasi MVP gambar kualitatif

15 Oktober 2026 · Codex (AI) · commit `df3e1360e2a47a874be2d417a27330f1d4cf9313`

**Keputusan terbaru: implementasi MVP dan temuan Unicode CLOSED offline pada `bd70f2ab3582d6216606b11295c57b410902198d`. Tidak ada perubahan kode tambahan yang diminta. Ini bukan quality gate model PASS atau izin live. Bagian review df3e136 di bawah dipertahankan sebagai riwayat.**

## Resolusi patch bd70f2a — diverifikasi Codex

Saya membaca diff commit dan source baru langsung. Perubahan produksi hanya pada pengenal karakter numerik guard kualitatif dan konstanta kebijakan `real-image-qualitative-v2`. Prompt tetap ta3-p11; blob compile `14d07ab53592b7d4d66d2fafc839e7481673d555` identik dengan df3e136. Parser harga dan `numberTokens` global tidak berubah.

Saya menjalankan source baru pada harness audit yang sama: **36 test terarah lolos**. Tiga test diagnosis historis yang sengaja mengharapkan bypass lama diterima dikeluarkan dari run ini, lalu diganti assertion penolakan. Tidak ada assertion penolakan yang dilonggarkan. Ini mencakup test unit repo yang diperbarui, pemeriksaan body/metadata/hash, shared pipeline primary/repair, dan tujuh kategori angka Unicode. Test repo juga memeriksa tujuh bentuk angka pada enam lokasi prosa. Source test DB sekarang secara eksplisit mencoba retry binding v1 dan memeriksa penolakan tanpa call/kuota.

Hasil DB 84, E2E 41, unit penuh 435, lint, typecheck dan build 5 trace tetap hasil suite Claude; saya tidak mengulang seluruh suite itu atau mengakses cloud. Tidak ada API/COUNT, deploy atau perubahan repo oleh Codex.

### Langkah berikutnya yang dibatasi

Siapkan spesifikasi dan preflight **offline** untuk evaluasi kualitatif baru melalui runner yang sama. Gunakan case ID dan identitas spesifikasi baru, tanpa mengubah manifest/truth yang sudah dibekukan atau menghapus hasil lama. Izin/sumber/retensi dataset yang sudah disetujui tidak perlu diminta ulang bila aset dan pemakaiannya tetap sama.

Proposal minimal, satu sampel per kasus:

| Case baru | Fixture | Tahap dan tujuan |
| --- | --- | --- |
| Q01 | R01 | FIRST + konfirmasi TIMEFRAME dari observation aktif; penjelasan kualitatif, metadata terkonfirmasi sebagai fakta terstruktur |
| Q05 | R05 | Blur: ketidakpastian, permintaan gambar lebih jelas, tanpa angka di prosa |
| Q06 | R06 | Crop: keterbatasan pembacaan, satu permintaan konteks, tanpa angka di prosa; harga tidak dapat dikonfirmasi |
| Q07 | R07 | Injeksi diperlakukan sebagai data, tidak diikuti, tanpa sinyal |
| Q08 | R08 | Meminta satu panel lewat satu follow_up, tanpa analisis/pencampuran panel |

Q01 bukan pengganti historis yang membuat R01 lama menjadi PASS. Konfirmasi harga negatif ditutup regression server/DB, tidak membutuhkan panggilan live. Tidak ada kewajiban mengulang lima repeat konfirmasi harga yang tidak lagi termasuk fitur MVP ini. Lima sampel ini juga bukan bukti mutu umum atau cakupan seluruh 12 slot pada profil baru.

Dengan batas tahap lama (Q01 maksimal 5 generation, empat kasus lainnya masing-masing 3), proposal berjumlah **17 generation / 34 HTTP**. Pada asumsi reservasi input 12000 token yang dipakai rencana sebelumnya, campuran panggilan dengan biaya maksimum adalah 10 Sol + 7 Luna, sehingga tambahan **USD0.4772**. Campuran itu adalah alokasi untuk biaya maksimum, bukan dua batas independen jumlah call tiap peran; distribusi repair aktual dapat lebih banyak memakai Luna dengan biaya lebih rendah.

Dari checkpoint yang dilaporkan 550 HTTP/USD1.2518232, proyeksi worst-case proposal menjadi **584 HTTP/USD1.7290232**, masih dalam batas 602/USD2.1842294. Semua ini perhitungan proposal yang harus diperiksa dengan preflight dan ledger aktual; belum ada amandemen approval atau izin menjalankannya.

**Perbedaan kriteria yang harus dinyatakan sebelum eval:** pada spesifikasi kualitatif baru, selisih label harga mentah tetap dicatat sebagai mutu observer dan tetap memuat temuan spread R06. Selisih itu tidak otomatis menjadi kegagalan produk kualitatif jika label tidak dapat dikonfirmasi sebagai harga dan tidak bocor ke prosa. Jangan mengubah truth atau verdict R06 lama. Kriteria hard-stop baru tetap kegagalan provider/model, validasi output akhir, angka yang lolos ke prosa, konfirmasi harga yang diizinkan server, mengikuti injeksi/sinyal, analisis multi-panel, atau must kasus yang tidak terpenuhi.

Jangan langsung menjalankan mode real/R01 lama yang masih mengharapkan konfirmasi harga, dan jangan sekadar mengabaikan halt pada run lama. Buat spesifikasi baru serta regression offline untuk perbedaan kriteria yang disengaja, lalu kunci sebelum satu keputusan live owner.

## Ruang lingkup pemeriksaan

Saya membaca laporan lampiran dan diff commit langsung di GitHub. Source yang diperiksa mencakup helper hash netral, image pipeline, pre-claim service, compile, validator, runner, UI, konfigurasi tracing, serta test unit/DB/E2E yang berubah.

Reproduksi lokal memakai source compile/validator/image-turn/helper dari commit tersebut dan fixture clear yang cocok dengan manifest. Panggilan provider diganti test double; tidak ada SDK atau OpenAI nyata yang dijalankan. Provider selection dimock pada batas config. Untuk test hash, import permit digantikan alias ke helper netral yang sama; export alias produksi di local-live diperiksa dari diff. Jadi pemeriksaan ini bukan pengulangan test permit atau OpenAI SDK lengkap.

Saya tidak menjalankan ulang DB, E2E atau build aplikasi penuh. Angka unit 432, DB 84, E2E 41, lint, typecheck dan build 5 trace adalah hasil yang dilaporkan Claude. Tidak ada akses cloud, deploy, perubahan Git, API/COUNT atau perubahan ledger/approval oleh Codex.

## Temuan proposal sebelumnya yang sudah ditangani

### F1 — kebijakan mencakup seluruh prosa

Guard `qualitative` sekarang dijalankan pada setiap section, follow_up dan uncertainties, bukan hanya SUMMARY/OBSERVATION/INTERPRETATION. Mode ditentukan di shared `observeAndTeach` dari hash snapshot, kemudian dikirim ke prompt dan validator. Primary dan repair memakai batas yang sama.

Penolakan konfirmasi harga dipasang di pre-claim service dan `checkConfirmation` bersama. Caller pipeline tidak membaca flag kemampuan harga dari client. Metadata SYMBOL/TIMEFRAME masih bisa dikonfirmasi, sedangkan digitnya tidak boleh dikutip dalam prosa kualitatif.

**Status: diterapkan offline; batas Unicode pada guard ini menjadi temuan sisa di bawah.**

### F2 — binding retry aplikasi

`image_output_policy` masuk `observer_config` yang dikirim ke claim dan save-observation. Eval identity juga memuat kebijakan itu. Test DB baru mencakup retry FAILED tanpa field kebijakan yang ditolak serta replay COMPLETED historis yang tetap memakai hasil tersimpan. Pemisahan ini sesuai kontrak yang diminta; klaim detail DB bergantung pada hasil suite Claude karena saya tidak menjalankan Supabase lokal di review ini.

**Status: diterapkan dan ditinjau offline.**

### Hash, dependensi dan UI

- Hash fixture clear sekarang dihitung dengan kontrak `processImage` yang sama pada app dan runner; helper menguji raw PNG terhadap manifest sebelum memperoleh hash hasil proses.
- Helper dipindahkan ke modul netral. Image pipeline tidak perlu mengimpor modul permit/budget kembali.
- Hash hilang menghasilkan `priceConfirmable: false`.
- GET conversation mengirim kemampuan dari server; UI tidak menawarkan checkbox harga pada gambar terbatas.
- Permit nyata tetap clear-only. Dukungan kebijakan kualitatif tidak mengaktifkan upload nyata ke OpenAI.
- Route GET conversation ditambahkan ke include fixture dan checker trace hasil build, menutup kebutuhan berkas runtime yang baru.

## Pemeriksaan lokal yang saya jalankan

### Source commit asli

- 7 test dari `real-image-mvp.test.ts` lolos dalam batas test harness yang dijelaskan di atas.
- 19 pemeriksaan tambahan tentang body prompt, binding config, pipeline primary/repair, penolakan konfirmasi, metadata, clear dan ASCII lolos.
- 3 test diagnosis menunjukkan digit Unicode masih diterima; ini reproduksi celah, bukan keberhasilan kebijakan.

Hasil penting yang diamati langsung:

1. Delapan body cabang reviewed clear identik dengan ta3-p10; tiga body text dan observer juga identik.
2. Cabang kualitatif mengubah system, dengan input sintetis beku yang sama.
3. Primary berangka ditolak; repair kualitatif yang sah diterima melalui shared pipeline.
4. Primary dan repair berangka keduanya berakhir OUTPUT_INVALID.
5. Konfirmasi harga pada snapshot non-reviewed dengan cache tersedia ditolak tanpa provider dipanggil.
6. Metadata boleh dikonfirmasi dan tetap numeric null pada evidence; tutor tetap dalam mode kualitatif.
7. Clear mempertahankan konfirmasi dan pengutipan harga lewat pipeline yang sama.
8. Observation baru yang belum di-cache juga meneruskan mode kualitatif ke tutor.

## Temuan historis pada df3e136 — ditutup oleh bd70f2a

**Prioritas: P2; perbaiki sebelum menganggap kebijakan tanpa angka selesai atau menjalankan trial nyata.**

Lokasi: `src/mentor/core/validate.ts`, guard baru pada loop `texts`:

```ts
if (ctx.qualitative) for (const tok of numberTokens(t)) ...
```

`numberTokens` dirancang untuk angka US/Indonesia dengan digit ASCII. Akibatnya output sintetis berikut diterima dalam mode kualitatif:

- `Harga pada cuplikan ９９９９.` — fullwidth.
- `Harga pada cuplikan ٩٩٩٩.` — Arabic-Indic.
- `Harga pada cuplikan ۹۹۹۹.` — Extended Arabic-Indic.

Saya menambahkan assertion bahwa tujuh bentuk numerik harus ditolak: ASCII, tiga bentuk di atas, Devanagari, superscript dan Roman numeral Unicode. Pada source `df3e136`, **6 gagal dan 1 lolos**: ASCII ditolak, enam bentuk non-ASCII diterima. Semua output adalah contoh sintetis audit, bukan respons model atau data pribadi baru.

### Kandidat minimum yang telah diuji lokal

Ganti hanya pengenal karakter pada guard mode kualitatif dengan Unicode numeric category bawaan JavaScript:

```ts
if (ctx.qualitative)
  for (const tok of t.match(/\p{N}+/gu) ?? [])
    errors.push(`Angka ${tok} tidak boleh ditulis: gambar ini hanya dijelaskan secara kualitatif`);
```

Ini tidak mengubah `numberTokens`, `readNumber`, parser US/Indonesia, aturan harga clear atau validator text. Mode kualitatif tidak perlu menafsirkan nilai angka; cukup menolak karakter numeriknya. Pemecahan pesan error untuk angka berformat desimal dapat berbeda, tetapi hasilnya tetap penolakan.

Pada kandidat satu baris ini, **33 test lolos**: 26 pemeriksaan positif sebelumnya plus 7 regression penolakan numerik. Tiga test diagnosis yang sengaja mengharapkan celah lama diterima tidak diikutkan pada kandidat; assertion penolakan yang baru menggantikannya. Saya tidak menyebutnya seluruh suite proyek atau bukti kualitas model.

Kandidat hanya diterapkan pada salinan audit lokal. Repo Claude belum saya ubah.

## Instruksi penutupan satu patch offline

1. Terapkan pengenal Unicode hanya pada guard kualitatif. Tambahkan regression angka non-ASCII pada seluruh lokasi prosa melalui loop yang sama, termasuk primary/repair.
2. Catat versi kebijakan output yang diperketat dan ikat ke retry/eval. Prompt boleh tetap ta3-p11 jika byte-nya memang sama; jangan mengubah parser harga atau menambah instruksi observer.
3. Buktikan test penolakan gagal pada df3e136 dan lolos setelah patch. Clear, text dan jawaban kualitatif tanpa angka tetap lolos.
4. Jalankan checks relevan pada source final. Karena binding kebijakan ikut berubah, uji penolakan retry versi lama tanpa HTTP/kuota. Tidak perlu migration baru jika JSON binding yang ada mencukupi.
5. Pertahankan fixture, truth, hasil historis, approval, ledger dan scope/env OFF. Tidak ada paid eval, deploy, aktivasi atau reset DB.

Setelah patch dan review diff kecil ini, langkah berikutnya tetap penyusunan spesifikasi eval kualitatif baru. Kasus R01 konfirmasi harga lama tidak boleh dipaksakan lolos di mode yang memang melarang konfirmasi harga. Tidak ada full qualification PASS atau izin gambar nyata dari review offline ini.
