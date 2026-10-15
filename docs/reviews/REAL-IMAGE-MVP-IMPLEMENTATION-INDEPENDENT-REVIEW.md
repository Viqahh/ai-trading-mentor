# Review independen implementasi MVP gambar kualitatif

15 Oktober 2026 · Codex (AI) · commit `df3e1360e2a47a874be2d417a27330f1d4cf9313`

**Keputusan: F1/F2 dari review proposal sudah ditangani secara offline. Ada satu temuan sisa pada larangan angka Unicode yang perlu patch lokal sebelum review ini ditutup. Tidak perlu proposal ulang, parser harga baru, paid eval atau perubahan desain.**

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

## Temuan sisa — larangan angka hanya memakai tokenizer ASCII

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
