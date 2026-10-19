# TA6 — perencanaan UI/UX dan akses pengguna (PLANNING, 16 Oktober 2026)

**Status (17 Oktober 2026):** **M1 selesai dan dirilis ke Preview privat** (source `ab9761d`, catatan rilis `350329e`, live OFF; review Codex F1–F3 CLOSED offline) — [TA6-M1](TA6-M1.md), [hasil](../reviews/TA6-M1-RESULT.md). **M2 (akun) CLOSED** — dirilis ke Preview privat 19 Okt (source `fcaacc5`, catatan rilis `4ea560c`) — [TA6-M2](TA6-M2.md). **M3 (UI/UX) IMPLEMENTED offline** — [TA6-M3](TA6-M3.md) (desain owner 19 Okt; revisi mobile + koreksi layar pendek 19 Okt; **dirilis ke Preview privat** 19 Okt dari e988ed7; uji HP owner pending, belum CLOSED). D-68 ACCEPT WITH LIMITATIONS (termasuk audit Q01/Q07), tanpa rerun. Semantic cache **ditunda** (bukan cakupan TA6).

## Inventaris: yang sudah ada
| Area | Sudah ada (kode/test) |
| --- | --- |
| Login | Email + password (Supabase Auth), sesi cookie, `?next=` hanya same-origin, `?c=` membuka percakapan yang benar setelah login (E2E). |
| Signup | Publik **mati** (`enable_signup = false`); akun dibuat owner/admin. |
| Consent | Kartu ketentuan pilot/uji owner sebelum AI nyata, tercatat di scope (`consented_at`). |
| Kuota per user | Pesan mentor harian (`MENTOR_DAILY_TURN_LIMIT`, default 30), upload harian (`MENTOR_DAILY_UPLOAD_LIMIT`, 20), analisis gambar harian (`MENTOR_DAILY_IMAGE_LIMIT`, 10) → `RATE_LIMITED` (429) dengan pesan. |
| Budget AI | Scope per tester/owner: HTTP, generation, per-flow, USD; reservasi atomik Postgres sebelum tiap HTTP; kill switch env + DB; sisa jatah tampil di UI. |
| Batas bersamaan | Satu turn PENDING per percakapan (`TURN_ACTIVE` 409), lease attempt 75 s, retry idempoten (`client_turn_id`, binding versi). |
| UI | Composer responsif (1024×768, 390×844), upload/drag-drop/preview, panel Mode/Detail/Periksa label satu per satu, status gambar, kemampuan konfirmasi dari server, catatan kualitatif, refresh/retry, pesan error per kode. |

## Belum ada (kandidat TA6)
1. **UI/UX interaktif:** tur singkat fitur, contoh pertanyaan bebas (bukan template wajib), umpan balik progres yang lebih jelas saat observer/tutor berjalan, tampilan evidence/ref yang lebih mudah dibaca, aksesibilitas penuh (audit pembaca layar/kontras).
2. **Onboarding:** halaman awal untuk pengguna baru (tujuan app, batas: bukan saran investasi, gambar hanya kualitatif), pemilihan level/gaya awal.
3. **Signup + verifikasi email:** pendaftaran terkendali (undangan atau allowlist domain), verifikasi email, halaman status verifikasi; tetap tanpa signup publik terbuka sampai diputuskan.
4. **Lupa/reset password:** alur email reset (Supabase `resetPasswordForEmail`), halaman ganti password, rate limit permintaan reset.
5. **Kuota yang terlihat:** sisa kuota harian (pesan/upload/gambar) di UI untuk semua pengguna, bukan hanya kartu uji AI nyata; reset harian yang dijelaskan.
6. **Rate limit:** per pengguna per menit dan per IP untuk endpoint mahal (turns, upload, login/reset) — saat ini hanya kuota harian.
7. **Batas request bersamaan lintas percakapan:** per pengguna (mis. maks N turn PENDING) dan global per deployment; saat ini hanya per percakapan.
8. **Ditunda:** semantic cache — D-68: probe offline tidak memisahkan negasi/arah/rujukan history; belum ada jawaban yang direview ([laporan](../reviews/D68-CONVERSATION-LATENCY.md)).

## M1 keamanan dan beban
Rancangan konkret (inventaris ada vs gap, matriks rate limit per jalur, concurrency, ownership dua akun, secret/RLS, isolasi cache, load test, release gate): [TA6-M1](TA6-M1.md). PLANNING.

## Urutan usulan
Kuota terlihat + rate limit/concurrency (risiko biaya) → lupa password → onboarding + UI interaktif → signup terkendali + verifikasi. Status tetap **PLANNING**. Pekerjaan dikelompokkan per milestone (M1 biaya/keamanan: kuota terlihat + rate limit + concurrency; M2 akun: lupa password + signup terkendali + verifikasi; M3 pengalaman: onboarding + UI interaktif). Di dalam milestone, tiap butir memakai checklist internal (spec → regression → review) tanpa approval per butir; **keputusan owner satu kali per milestone** (mulai implementasi, lalu terima hasil/deploy).
