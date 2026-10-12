# Handoff perbaikan UI — SELESAI, jangan jalankan ulang

Perbaikan utama c1a6c29 dan dua guard36d7d59 telah diterima review eksternal Codex. [Review penutupan](D61-TA3-UAT-UI-CODEX-REVIEW.md). Satu antrean aktif ada di WORK-NEXT repo: retest owner Safari dan acceptance. Tidak ada API, prompt/model baru, atau patch ulang yang diminta. Instruksi lama berikut hanya arsip; salinan Downloads tidak menentukan antrean terbaru.

---

# Checkpoint Codex setelah c1a6c29 — hanya dua guard konfirmasi tersisa

**Bagian utama A/B di bawah sudah diimplementasikan dan happy path diterima eksternal. Jangan mengulang redesign/audit penuh.** Baca [review Codex](D61-TA3-UAT-UI-CODEX-REVIEW.md). Dua kasus turunan dari requirement lama masih terbuka:

1. `CONTEXT_CHANGED` harus membersihkan pilihan secara eksplisit; `setConfirm(null)` sekarang fallback ke stored confirmation yang baru ditolak. Reproduksi POST error dengan GET unchanged, periksa centang terlepas dan new-send confirmed=null. Retry immutable tetap original.
2. Draft centang yang belum dikirim harus terikat snapshot/observation. Parent array tidak memiliki scope; key pada child tidak membersihkannya. Reproduksi GET reading baru dengan ID label sama/nilai berbeda ketika ada draft lama; pilihan lama tidak boleh diterapkan ke observation baru. Cek scope sebelum derivasi/send, bukan hanya reset asynchronous.

Gunakan Ponytail full dan pola existing, tanpa tabel/endpoint/dependency baru. Tambahkan dua regression yang gagal pada c1a6c29, perbaiki minimum, jalankan lint/typecheck/unit yang relevan dan e2e konfirmasi; build bila TSX berubah. Jangan ulang DB suite kalau server/DB tidak diubah. Jangan hanya mengganti assertion agar hijau.

Pertahankan fix tampilan dan happy path; tidak ada prompt/model/API/COUNT/approval/ledger atau eval ulang. Catat batas screenshot: viewport kecil membuktikan reachable setelah scroll, bukan Safari zoom nyata. Berikan URL mock siap dan owner retest3langkah setelah guard selesai. Update catatan/review/status berdasarkan hasil aktual lalu commit/push non-force. Tidak perlu konfirmasi scope lagi.

Scope UX awal sudah dikerjakan; riwayat handoff tetap tersedia di Git. Dua guard ini tidak mengubah backend/DB, kontrak retry, atau provenance. Jangan reset/restart Docker, mengganggu VSignal, mengubah flag produksi, merge, atau deploy.
