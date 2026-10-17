# TA6 M2 — akun (IMPLEMENTED offline, 17 Oktober 2026)

**Status: IMPLEMENTED offline (lokal).** Tidak ada perubahan cloud, deploy, aktivasi AI atau signup publik. Prompt, model, guard, approval, budget dan ledger historis tidak berubah. Tidak ada migration (hanya `supabase/config.toml` lokal + kode).

## Rancangan (mekanisme Supabase yang sudah ada)
| Kebutuhan | Implementasi |
| --- | --- |
| Signup terkendali, di server | Signup publik Supabase **tetap mati** (`enable_signup = false`). `POST /api/auth/signup`: bila `MENTOR_SIGNUP_ALLOWLIST` kosong → 422 `FEATURE_UNAVAILABLE` "Pendaftaran belum dibuka" (halaman `/signup` juga dirender server). Alamat yang cocok (alamat persis atau `@domain`) → admin API membuat akun **tanpa password** + `auth.resend({type:"signup"})`. Password baru dibuat **setelah** tautan verifikasi diikuti, sehingga orang lain tidak bisa mendaftarkan alamat Anda dengan password miliknya. |
| Verifikasi email + kirim ulang | Email Supabase (PKCE) → `GET /auth/callback` menukar `code` → `/auth/password?new=1`. `POST /api/auth/resend` (halaman `/signup/resend`). |
| Lupa / reset password | `POST /api/auth/recover` → `resetPasswordForEmail` (PKCE) → callback → `/auth/password`. |
| Set password | `POST /api/auth/password` hanya dalam 15 menit setelah sesi tautan email (JWT `amr` = `email/signup` atau `recovery`, diverifikasi `getClaims`); sesi password biasa → 403, tanpa sesi → 401. Setelah berhasil: `signOut({scope:"others"})` — sesi lain dicabut, sesi ini tetap. |
| Kebijakan password | Sama dengan Supabase: `minimum_password_length = 8`, `password_requirements = "letters_digits"`; app memeriksa hal sama (+ ≤ 72 byte) di klien dan server; Supabase menegakkannya lagi. |
| Tanpa enumerasi | Signup, resend dan recover menjawab teks yang sama untuk alamat terdaftar, belum terdaftar, tidak diizinkan atau sudah terverifikasi. |
| Rate limit auth | Kelas M1 `auth`: per hash alamat 3/jam, per IP tepercaya 10/10 menit, global 60/menit (fail-closed); tidak diskalakan di server test. Di belakangnya: limit Supabase Auth (mis. satu email per tipe per alamat ±60 s, sign-in 30/5 menit/IP). |
| Redirect aman | `safeNext` bersama (hanya path same-origin; tanpa `//`, `/\`, skema, CR/LF) di login dan callback; tujuan tautan email dibangun dari `MENTOR_APP_ORIGIN`, bukan Host request; redirect callback memakai origin app; `additional_redirect_urls` Supabase membatasi target. Tautan rusak/kedaluwarsa/dipakai ulang → `/login?notice=link` (satu pesan netral). |
| Sesi | Proxy: halaman akun terbuka tanpa sesi; halaman lain tetap wajib login; API tetap memverifikasi sesi per request. |

## Bukti (lokal, email ke Mailpit lokal — tidak ada email nyata)
- **E2E `e2e/auth.spec.ts` (8):** signup → email → tautan → kebijakan password (tanpa angka, konfirmasi beda) → masuk; jawaban sama untuk alamat lain/terdaftar dan tanpa email ke akun terdaftar; API menolak email tak valid (422), tidak membuat akun untuk alamat di luar allowlist, Origin asing 403; resend #4 → 429 + Retry-After tanpa email tambahan (UI menampilkan pesan); tautan dipakai ulang dan tautan dirusak → notice; tautan reset **kedaluwarsa** (recovery_sent_at dimundurkan 2 jam di DB lokal) → notice; reset: alamat tak dikenal jawaban sama, password sama ditolak, perangkat lain keluar, password lama ditolak, password baru masuk; API password: 401 tanpa sesi, 403 untuk sesi password biasa; `?next=//evil` dan callback `?next=https://evil` tetap di origin app.
- **Unit `tests/unit/m2-auth.test.ts` (7):** signup tertutup tanpa panggilan Supabase; allowlist (alamat/domain, tanpa kecocokan sufiks palsu); jawaban identik; kebijakan password; `safeNext`; set password ditolak untuk `amr` password/kedaluwarsa, berhasil untuk recovery/signup dengan `signOut(others)`.
- **Probe Supabase lokal** (sebelum implementasi): akun tanpa password + resend signup PKCE berhasil; `amr` `email/signup`/`recovery`; tautan dipakai ulang → `otp_expired`; kode dipakai ulang ditolak; password lemah `weak_password`; setelah `signOut(others)` token sesi lain: `/user` 403 `session_not_found`, refresh 400.

## Keterbatasan
- Waktu respons signup dapat sedikit berbeda antara alamat yang diizinkan (dua panggilan Supabase) dan tidak — kebocoran waktu kecil terhadap isi allowlist, bukan terhadap keberadaan akun.
- Tautan email dibuka di browser lain (tanpa PKCE verifier) → email tetap terverifikasi oleh Supabase, tetapi pengguna diarahkan ke notice dan perlu "Lupa password" untuk membuat password.
- Token akses lama tetap sah secara kriptografis sampai kedaluwarsa (≤ 1 jam), tetapi server app memverifikasi sesi lewat `getUser` sehingga sesi yang dicabut langsung ditolak.
- Email lokal = Mailpit. Email cloud Supabase bawaan sangat terbatas (hanya cocok untuk alamat tim); pengguna di luar tim butuh SMTP sendiri (keputusan terpisah).

## Paket rilis M2 (untuk review; belum dijalankan)
1. Source: commit final batch ini; tidak ada migration.
2. **Supabase Preview `nsjyakdlrlmhcoliqddo` (Auth, lewat dashboard/`config push` setelah diff):** `enable_confirmations = true`, `minimum_password_length = 8`, `password_requirements = letters_digits`; redirect URL `https://ai-trading-mentor-preview-*-viqahhs-projects.vercel.app/auth/callback`; `enable_signup` **tetap false**. Verifikasi read-only lewat `config diff` dan `/auth/v1/settings`.
3. **Env Vercel Preview:** `MENTOR_SIGNUP_ALLOWLIST` **tidak diset** (signup tertutup) kecuali owner memutuskan daftar undangan; `MENTOR_APP_ORIGIN` tetap `vercel-deployment`.
4. **SMTP:** tetap bawaan Supabase untuk uji owner; SMTP sendiri sebelum pengguna di luar tim (keputusan terpisah).
5. Deploy Preview tanpa Production/alias, live tetap off; verifikasi: login, lupa password ke alamat owner, callback, set password, sesi lain keluar; `/signup` = "belum dibuka".
6. Rollback: redeploy commit sebelumnya; pengaturan Auth dikembalikan (konfirmasi email dapat dimatikan lagi); tidak ada perubahan DB.
