## Follow-up Codex — kedua guard ditutup (13 Oktober 2026)

Baseline terbaru: `36d7d59ead5ccabb15edbfcda410d3b7bf5d7ec0`. Codex membaca patch13baris dan dua regression e2e baru. CONTEXT_CHANGED kini menulis pilihan kosong eksplisit dengan reading scope; draft pilihan menyimpan snapshot/observation scope dan dicek sebelum chosen/send. Dua ekspresi source yang dahulu menghasilkan stale selection dijalankan ulang dengan state sintetis yang sama: keduanya sekarang menghasilkan chosen=[]. Ini pemeriksaan derivasi source, bukan eksekusi browser Mac.

Regressions baru mencakup POST context-changed + GET unchanged + next-send tanpa confirmed, serta reading baru dengan ID label sama/nilai berbeda + draft lama tidak mengikuti. Replay/retry asli tidak diubah. Laporan Claude343unit/e2e35/lint/typecheck/buildPASS; DB65 adalah bukti sebelumnya, tidak diulang untuk patch klien.

**Review eksternal menerima perbaikan dua guard. Tidak ada finding terbuka yang meminta patch/UX redesign atau API/eval ulang dari review ini.** Satu antrean aktif: owner retest Safari3langkah dan keputusan acceptance nyata. Human gates masihpending, image produksi false, ledger tidak berubah. Gunakan WORK-NEXT repo sebagai antrean terbaru; handoff perbaikan telah selesai dan salinan Downloads lama tidak boleh membuka tugas lagi.

---

# D-61 — review Codex perbaikan UI c1a6c29 (13 Oktober 2026)

Baseline: `c1a6c29c576cee2c8c6bc6185b0fa1fa4705d5a3`. Codex membaca diff, source dan dua regression e2e baru, serta melihat screenshot after390/after1440-labels/after720x450. Tidak menjalankan Mac/Playwright atau API. Checks343unit/65DB/33e2e berasal dari laporan Claude.

## Diterima dalam scope

- Kontrol Mode/Detail/label memakai button + chevron + aria-expanded; evidence disclosure terlihat sebagai kontrol.
- Panel gambar lebih ringkas, hanya satu composer panel terbuka, panel menutup setelah send; sidebar/chat memperoleh ruang lebih besar pada desktop yang ditunjukkan.
- Happy path konfirmasi berasal dari request terakhir yang selesai, memeriksa observation_id, bertahan pada follow-up/refresh, dan explicit empty-send menghapusnya. Ringkasan mock tidak lagi menyangkal konfirmasi.
- Server/DB/prompt/model/approval/ledger tidak ikut berubah; bukti eval text/image tidak perlu diulang.
- Regression baru memeriksa POST payload/status/follow-up/reload/clear/new-image dan operability layout. Ini peningkatan nyata, tetapi tidak mencakup dua state di bawah.

## Dua celah yang masih perlu guard kecil

### 1. CONTEXT_CHANGED kembali memilih konfirmasi yang baru ditolak

Catch sekarang melakukan `setConfirm(null)`. `chosen = confirm ?? sentConfirm` kemudian mengembalikan konfirmasi dari request tersimpan. Jika GET masih menunjukkan turn/observasi lama (misalnya cache kompatibel berubah), next new-send membentuk kembali selector dengan konfirmasi yang ditolak. Server tetap fail-closed, tetapi user dapat terjebak error yang sama.

Bukti: Codex mengambil ekspresi activeObsId/lastSent/sentConfirm/chosen **langsung dari source c1a6c29** dan menjalankannya dengan state sintetis last completed request `reading-old/lbl-3`, confirm=null setelah error, GET unchanged. Hasil: activeObsId=reading-old, sentConfirm=[lbl-3], chosen=[lbl-3]. Ini reproduksi ekspresi state, bukan klaim full-browser reproduction.

Perbaikan: CONTEXT_CHANGED harus menghasilkan **pilihan kosong eksplisit**, tidak mode fallback/null. Jangan mengubah input asli untuk retry atau otomatis mengonfirmasi ulang. Tambahkan e2e: konfirmasi telah terkirim → POST context-changed → GET unchanged → composer tidak memulihkan centang yang ditolak → new-send tanpa confirmed. Error/guard backend tetap berlaku.

### 2. Pilihan belum dikirim tidak terikat snapshot/observation

Parent menyimpan `confirm: string[] | null`, lalu chosen memakai array itu tanpa mengecek asal. `key` pada ActiveImage hanya remount child; ia tidak mereset state parent. Jika GET mengganti pembacaan ketika ada pilihan lokal yang belum dikirim, label ID yang sama dapat dipakai pada reading baru meskipun nilainya berbeda.

Bukti ekspresi source yang sama: localconfirm=[lbl-3] dari reading-old; GET mempunyai latest completed reading-new tanpa konfirmasi, lbl-3 kini bernilai berbeda. Hasil: activeObsId=reading-new, sentConfirm=[], chosen=[lbl-3]. New POST menempelkan reading-new pada pilihan lama. Validator ID di server tidak dapat membedakan persetujuan manusia yang berasal dari reading-old jika ID tersebut valid di reading-new.

Perbaikan: simpan asal **snapshot_id + observation_id** bersama draft pilihan, atau ikat draft dengan key yang dicek **sebelum derivasi/send**. Hanya matching scope boleh berlaku; scope lain dibuang. Hindari sekadar useEffect reset setelah pilihan lama sempat dipakai. Tidak menambah persistence/table/service. Tambahkan regression reading berubah dengan ID label sama tetapi nilai berbeda; centang lama tidak mengikuti, next-send tidak menyatakan confirmed untuk reading baru.

## Batas review visual

Desktop screenshot menunjukkan perbaikan affordance dan panel. Screenshot390 yang disimpan mengambil bagian atas halaman, tidak memperlihatkan composer dalam initial viewport; tests menggunakan scrollIntoView. Screenshot720x450 memperlihatkan composer setelah halaman di-scroll. Jadi klaimnya **reachable dengan scroll dan viewport emulation**, bukan bahwa semua kontrol langsung terlihat di awal halaman atau Safari zoom200% telah diuji. Safari/mobilefisik/Figma tetap NOT_CHECKED. Jangan memulai redesign baru dari catatan ini; owner retest tetap menentukan kenyamanan nyata.

## Satu antrean

Tutup hanya dua guard di atas dalam batch yang sama, dengan regression offline. Pertahankan desain/happy-path fix yang sudah diterima. Jalankan checks relevan, siapkan server mock dan minta satu owner retest tiga langkah. Tidak ada eval/API/COUNT/model/prompt/approval baru. Formal human acceptance tetap pending.
