# Security and operations
Version 0.1 · Kontrol yang diperlukan untuk fitur ini, bukan proyek compliance terpisah.

## Access dan environment
Reuse session host jika aman; prototype tanpa host gunakan DEV terisolasi. Tidak membuat user-facing publik tanpa authentication/quota.
Per-resource ownership conversation/preferences/snapshot/attachment diverifikasi server dan RLS bila digunakan. Jangan percaya user_id payload. Cross-user requests masuk critical tests.
Secrets server-only, tidak NEXT_PUBLIC, tidak commit .env, tidak log prompt berisi keys. DEV/Preview/Production data terpisah, migrations additive dan reviewed.
Host integration harus memeriksa CSRF/origin untuk session cookie, CORS allowlist dan per-user rate limits.

## Upload
Satu image per turn pada MVP; JPEG/PNG/WebP, ≤5MiB, dimensions maksimum 4096×4096 dan 16 megapixels. Client check untuk UX, server sniff/decode untuk enforcement.
Tolak SVG, HTML, animated files, invalid bytes, decompression bombs, arbitrary remote URL fetch. Strip EXIF; re-encode untuk menghapus metadata dan payload tambahan. Simpan private, signed access pendek, verifikasi owner.
Gambar dapat berisi prompt injection; observer tidak mengikuti instruksi dalam gambar. Screenshot bukan authorization menjalankan tool.
Tidak mengirim image ke provider sebelum Send. Preview Remove menghapus attachment draft yang tersimpan; local-only preview dibuang langsung.

## Retention baseline untuk prototype/pilot
- Unsent attachments: expire 24 jam.
- Sent attachments dan associated image observations: expire 30 hari.
- Conversations/preferences: disimpan sampai user delete atau account deletion; kebijakan ini terlihat sebelum pilot.
- Saat image expire, history menunjukkan attachment expired dan metadata yang aman; tidak mengklaim dapat menganalisis ulang gambar yang hilang.
- Delete conversation menghapus attachment miliknya dan snapshot yang tidak direferensikan conversation lain.
Provider retention/training use mungkin berbeda. TA0 memeriksa account/API terms dan data handling nyata sebelum user image pilot; jangan menjanjikan “tidak digunakan training” tanpa dasar.
Evals menggunakan fixture berizin tanpa data akun/trade personal.

## Reliability
Atomic turn claim, revision checks, at-most configured attempts, AbortSignal dan loading/error state. UI double-click tidak membuat provider calls baru.
Aplikasi menyimpan envelope selesai sebelum return. Network retry mengambil turn existing. Failed output tidak memajukan learning state.
Partial JSON tidak dirender sebagai jawaban. Streaming status/loading boleh; content baru ditampilkan setelah validation.
Output invalid → satu repair bila budget tersisa → error terkendali. Tidak ada raw fallback.
Context unavailable → minta sumber, jangan synthesize candles.
Safe rollback: disable mode melalui feature flag sederhana; pertahankan reading history dan text education.

## Observability
Log request_id, pseudonymous owner id, model/prompt/schema/knowledge versions, source type, call count, tokens, latency, status dan error code.
Hindari raw chat/image/account details di default logs. Sample redacted debugging hanya atas kebutuhan dan kontrol akses.
Retention operational logs default 30 hari. Provider cost monitor dan quota atomic; jangan membocorkan spend metrics dalam chat UI.
Health checks mengecek aplikasi/config, bukan mengatakan “AI operational” tanpa pemeriksaan dependency aktual.

## Checklist pilot
Ownership isolation, secrets, upload rejection/deletion, provider deadline, quota, retry dedupe, context races, invalid output blocking, keyboard/focus dan expired file UI diperiksa pada fase terkait.
Production deployment memerlukan request deployment yang jelas serta config/credentials target; plan ini tidak melakukan deployment.
