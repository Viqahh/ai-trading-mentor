# TA6 M2 — akun (IMPLEMENTED offline, 17 Oktober 2026)

**Status: IMPLEMENTED offline (lokal).** Tidak ada perubahan cloud, deploy, aktivasi AI atau signup publik. Prompt, model, guard, approval, budget dan ledger historis tidak berubah. Tidak ada migration (hanya `supabase/config.toml` lokal + kode).

## Rancangan (mekanisme Supabase yang sudah ada)
| Kebutuhan | Implementasi |
| --- | --- |
| Signup terkendali, di server | Signup publik Supabase **tetap mati** (`enable_signup = false`). `POST /api/auth/signup`: bila `MENTOR_SIGNUP_ALLOWLIST` kosong → 422 `FEATURE_UNAVAILABLE` "Pendaftaran belum dibuka" (halaman `/signup` juga dirender server). Alamat yang cocok (alamat persis atau `@domain`) → admin API membuat akun **tanpa password** + `auth.resend({type:"signup"})`. Password baru dibuat **setelah** tautan verifikasi diikuti, sehingga orang lain tidak bisa mendaftarkan alamat Anda dengan password miliknya. |
| Verifikasi email + kirim ulang | Email Supabase (PKCE) → `GET /auth/callback` menukar `code` → `/auth/password?new=1`. `POST /api/auth/resend` (halaman `/signup/resend`). |
| Lupa / reset password | `POST /api/auth/recover` → `resetPasswordForEmail` (PKCE) → callback → `/auth/password`. |
| Set password | `POST /api/auth/password` hanya dalam 15 menit setelah sesi tautan email (JWT `amr` = `otp`, `recovery` atau `email/signup`, diverifikasi `getClaims`); sesi password biasa → 403, tanpa sesi → 401. **Batas (review C1):** aturan ini hanya untuk endpoint app; Supabase Auth sendiri menerima `updateUser({password})` dari sesi sah mana pun (`secure_password_change = false`), terbukti lokal untuk sesi password biasa dan sesi recovery berumur 1201 s. **Sesi (review C2):** `updateUser` Supabase sendiri mencabut semua sesi lain dan mempertahankan sesi ini (terbukti lokal pada Auth v2.197.0); tidak ada panggilan sign-out tambahan. |
| Kebijakan password | Sama dengan Supabase: `minimum_password_length = 8`, `password_requirements = "letters_digits"`; app memeriksa hal sama (+ ≤ 72 byte) di klien dan server; Supabase menegakkannya lagi. |
| Tanpa enumerasi | Signup, resend dan recover menjawab teks yang sama untuk alamat terdaftar, belum terdaftar, tidak diizinkan atau sudah terverifikasi. |
| Rate limit auth | Kelas M1 `auth`: per hash alamat 3/jam, per IP tepercaya 10/10 menit, global 60/menit (fail-closed); tidak diskalakan di server test. Di belakangnya: limit Supabase Auth (mis. satu email per tipe per alamat ±60 s, sign-in 30/5 menit/IP). |
| Redirect aman | `safeNext` bersama **berbasis parsing URL (review F1)**: wajib diawali `/`, tanpa karakter kontrol (tab, CR/LF, NUL), harus resolve ke origin dasar tetap, dan bentuk kanoniknya pun harus tetap same-origin (`/.//evil` → `/`); dipakai di login dan callback; tujuan tautan email dibangun dari `MENTOR_APP_ORIGIN`, bukan Host request; redirect callback memakai origin app; `additional_redirect_urls` Supabase membatasi target. Tautan rusak/kedaluwarsa/dipakai ulang → `/login?notice=link` (satu pesan netral). |
| Sesi | Proxy: halaman akun terbuka tanpa sesi; halaman lain tetap wajib login; API tetap memverifikasi sesi per request. |

## Bukti (lokal, email ke Mailpit lokal — tidak ada email nyata)
- **E2E `e2e/auth.spec.ts` (8):** signup → email → tautan → kebijakan password (tanpa angka, konfirmasi beda) → masuk; jawaban sama untuk alamat lain/terdaftar dan tanpa email ke akun terdaftar; API menolak email tak valid (422), tidak membuat akun untuk alamat di luar allowlist, Origin asing 403; resend #4 → 429 + Retry-After tanpa email tambahan (UI menampilkan pesan); tautan dipakai ulang dan tautan dirusak → notice; tautan reset **kedaluwarsa** (recovery_sent_at dimundurkan 2 jam di DB lokal) → notice; reset: alamat tak dikenal jawaban sama, password sama ditolak, perangkat lain keluar, password lama ditolak, password baru masuk; API password: 401 tanpa sesi, 403 untuk sesi password biasa; `?next=//evil` dan callback `?next=https://evil` tetap di origin app.
- **Unit `tests/unit/m2-auth.test.ts` (7):** signup tertutup tanpa panggilan Supabase; allowlist (alamat/domain, tanpa kecocokan sufiks palsu); jawaban identik; kebijakan password; `safeNext`; set password ditolak untuk `amr` password/kedaluwarsa, berhasil untuk recovery/signup dengan `signOut(others)`.
- **Probe Supabase lokal** (sebelum implementasi): akun tanpa password + resend signup PKCE berhasil; `amr` `email/signup`/`recovery`; tautan dipakai ulang → `otp_expired`; kode dipakai ulang ditolak; password lemah `weak_password`; setelah `signOut(others)` token sesi lain: `/user` 403 `session_not_found`, refresh 400.

## Koreksi review Codex b12db9f (19 Oktober 2026)
- **F1 (P1):** `/\t/evil.example` dan `/\t\\evil.example` (serta `/.//evil.example`, ditemukan saat memperbaiki) lolos cek awalan lama lalu dinormalisasi parser URL menjadi host lain. Kini diputuskan dari URL yang diparse. Regression: unit (daftar input jahat + path lokal valid), E2E login `?next=` ter-encode dan **callback dengan code exchange berhasil** (tautan reset asli, `next` diganti penyerang) → tetap di origin app dan sesi aktif. Pada source lama E2E ini mendarat di `chrome-error://` (host luar).
- **F2 (P2):** `post()` di form tidak pernah melempar; kegagalan jaringan → pesan aman, tombol aktif lagi, input tetap. Form password: "belum pasti password baru tersimpan…" dengan tautan Masuk/Lupa password, **tanpa kirim ulang otomatis** (E2E: tepat 1 request). Regression E2E request diputus untuk kedua form + percobaan ulang berhasil; gagal pada source lama.
- **C1:** klaim "sesi curian tidak bisa mengganti password" dihapus; batas sebenarnya dicatat (lihat tabel). Penegakan di sisi provider = keputusan pengaturan Auth terpisah (`secure_password_change` = reautentikasi dalam 24 jam, bukan aturan 15 menit ini).
- **C2:** `signOut(others)` dihapus karena redundan; DB test `tests/db/m2-sessions.test.ts` membuktikan `updateUser` saja: sesi lain `/user` 403 `session_not_found`, refresh 400 `refresh_token_not_found`, sesi ini 200; E2E reset tetap memeriksa perangkat lain (API app 401, halaman → login).

## Keterbatasan
- Waktu respons signup dapat sedikit berbeda antara alamat yang diizinkan (dua panggilan Supabase) dan tidak — kebocoran waktu kecil terhadap isi allowlist, bukan terhadap keberadaan akun.
- Tautan email dibuka di browser lain (tanpa PKCE verifier) → email tetap terverifikasi oleh Supabase, tetapi pengguna diarahkan ke notice dan perlu "Lupa password" untuk membuat password.
- Token akses lama tetap sah secara kriptografis sampai kedaluwarsa (≤ 1 jam), tetapi server app memverifikasi sesi lewat `getUser` sehingga sesi yang dicabut langsung ditolak.
- Siapa pun yang memegang sesi sah dapat mengganti password langsung lewat Supabase Auth (bukan lewat app) selama `secure_password_change = false`; aturan 15 menit hanya membatasi endpoint app.
- Pencabutan sesi diverifikasi pada Auth lokal v2.197.0; versi Auth cloud diverifikasi saat rilis.
- Email lokal = Mailpit. Email cloud Supabase bawaan sangat terbatas (hanya cocok untuk alamat tim); pengguna di luar tim butuh SMTP sendiri (keputusan terpisah).

## Paket rilis M2 (untuk review; belum dijalankan)
1. Source: commit final batch ini; tidak ada migration.
2. **Supabase Preview `nsjyakdlrlmhcoliqddo` (Auth, lewat dashboard/`config push` setelah diff):** `enable_confirmations = true`, `minimum_password_length = 8`, `password_requirements = letters_digits`; redirect URL `https://ai-trading-mentor-preview-*-viqahhs-projects.vercel.app/auth/callback`; `enable_signup` **tetap false**. Verifikasi read-only lewat `config diff` dan `/auth/v1/settings`.
3. **Env Vercel Preview:** `MENTOR_SIGNUP_ALLOWLIST` **tidak diset** (signup tertutup) kecuali owner memutuskan daftar undangan; `MENTOR_APP_ORIGIN` tetap `vercel-deployment`.
4. **SMTP:** tetap bawaan Supabase untuk uji owner; SMTP sendiri sebelum pengguna di luar tim (keputusan terpisah).
5. Deploy Preview tanpa Production/alias, live tetap off; verifikasi: login, lupa password ke alamat owner, callback, set password, sesi lain keluar; `/signup` = "belum dibuka".
6. Rollback: redeploy commit sebelumnya; pengaturan Auth dikembalikan (konfirmasi email dapat dimatikan lagi); tidak ada perubahan DB.
7. Opsional (keputusan terpisah): `secure_password_change = true` di Auth bila penggantian password lewat provider harus mensyaratkan reautentikasi (jendela Supabase 24 jam).
