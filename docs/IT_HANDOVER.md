# Luna AI: serah terima IT

Status per 30 Desember 2026. Dokumen ini tidak memuat secret. Nama repo, tabel dan identifier internal masih memakai nama lama (`ai-trading-mentor`, `mentor_*`). Itu disengaja.

> **Kode dan konfigurasi aplikasi siap diserahkan (30 Des 2026).** Tautan email berfungsi lintas browser/perangkat dan template Luna AI terpasang. Tindakan yang masih pending ada di §0.

## 0. Paket serah terima

| Item | Nilai |
|---|---|
| Repository | https://github.com/Viqahh/ai-trading-mentor |
| **Branch yang dipakai IT** | `codex/market-scenarios` — https://github.com/Viqahh/ai-trading-mentor/tree/codex/market-scenarios |
| Kode yang berjalan di Production | `a6dccf29aca6650959494682ba3dabfd84dff614`. Commit sesudahnya di branch ini hanya dokumen dan skrip SQL admin. SHA final branch: `git log -1 origin/codex/market-scenarios` (dicantumkan di pesan serah terima) |
| Branch default repo | `feat/ta1-text-mentor` — **tertinggal lebih dari 160 commit dan tidak punya commit yang belum ada di branch ini** (`git rev-list --left-right --count origin/feat/ta1-text-mentor...origin/codex/market-scenarios` → `0 …`); tidak memuat Luna AI. Jangan dipakai untuk deploy |
| Deployment aktif | `dpl_2j2FGwdYMjYc1gxefzoJRNxs4EsL` (source `a6dccf2`) di `https://ai-trading-mentor-production.vercel.app` |
| Migration terakhir di Production | `20261209000001_beta_terms_and_requests` (tercatat di `schema_migrations`) |
| Dokumen ini | `docs/IT_HANDOVER.md`; riwayat rilis di `docs/STATUS.md`, keputusan di `docs/DECISIONS.md` |

Branch ini belum di-merge dan tidak ada PR: workflow `.github/workflows/local-integration.yml` berjalan pada `pull_request`. Merge/PR adalah keputusan IT setelah menyiapkan Actions.

**Tindakan pending**

| Tindakan | Pelaksana | Cara |
|---|---|---|
| Akses `/admin` akun pemilik | Pemilik | Jalankan `docs/sql/grant-owner-admin.sql` di Supabase SQL Editor (env `MENTOR_BETA_ADMIN_IDS` sudah diset; tidak perlu deploy ulang) |
| Consent ulang ketentuan `beta-2` oleh supervisor | Supervisor | Login, baca ketentuan, tekan setuju. **Belum dilakukan** (consent supervisor masih `beta-1`; AI supervisor tertahan sampai itu) |
| Kontak resmi `MENTOR_CONTACT_EMAIL` | IT / pemilik | Isi alamat resmi kantor di env Production, lalu deploy ulang (§3). **Pending** |
| Migrasi SMTP ke SMTP perusahaan | IT, lalu pemilik | Urutan wajib §5. **Pending**; handover SMTP selesai hanya setelah langkah 1–4 terverifikasi |
| Checklist IT lain | IT | §9 |

## 1. Komponen

| Bagian | Layanan | Identitas |
|---|---|---|
| Aplikasi web (Next.js 16, React 19) | Vercel, project `ai-trading-mentor-production` | domain `ai-trading-mentor-production.vercel.app` |
| Database, Auth, Storage | Supabase | project ref `mpimwcjehdbgzlpbwgbo` |
| Model AI (tutor teks dan gambar) | OpenAI | key hanya di env server |
| Pencarian berita | Brave Search API | key hanya di env server |
| Data market (khusus akun internal) | Twelve Data (forex/logam), Binance data publik (crypto) | lisensi: penggunaan internal |
| DeepSeek | **OFF**. Adapter hanya diuji dengan mock dan belum pernah mengirim request. | |

GitHub Actions hanya berjalan saat ada `pull_request`. Deploy dilakukan manual lewat Vercel CLI; deploy otomatis dari git tidak dipakai.

## 2. Setup lokal

```bash
npm ci
npx supabase start          # Postgres, Auth, Mailpit lokal
npm run db:reset            # semua migration + data dev
cp .env.example .env.local  # isi nilai lokal; jangan commit
npm run dev
```

Pemeriksaan sebelum rilis:

```bash
npm run typecheck
npm run lint
npm test                    # unit + SQL (PGlite)
npx vitest run tests/ui     # UI di Chromium (Playwright)
npm run build               # termasuk cek trace dan audit secret bundle
```

## 3. Environment Production (nama saja; nilai ada di Vercel)

Wajib:
- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MENTOR_PRODUCTION_SUPABASE_REF`, `MENTOR_PRODUCTION_PROJECT_ID`.
- Origin: `MENTOR_APP_ORIGIN`. Chat hanya menerima tulisan dari origin ini. Host staged hanya bisa diuji lewat GET.
- AI: `OPENAI_API_KEY`, `MENTOR_PRIMARY_MODEL`, `MENTOR_OBSERVER_MODEL`, `MENTOR_MAX_OUTPUT_TOKENS` (2400), `MENTOR_FALLBACK_ENABLED`.
- Beta: `MENTOR_BETA_ACCESS=on`, `MENTOR_BETA_NEWS_ENABLED`, `BRAVE_SEARCH_API_KEY`, `MENTOR_IMAGE_ENABLED`, `MENTOR_HISTORICAL_PRODUCTION_ENABLED`, `MENTOR_HISTORICAL_PREVIEW_ENABLED`.
- Akun: `MENTOR_SIGNUP_OPEN=on` (signup publik), `MENTOR_SIGNUP_ALLOWLIST`.
- Admin: `MENTOR_BETA_ADMIN_IDS` berisi UUID akun admin, dipisah koma (sudah diset: akun pemilik). Harus cocok dengan tabel `mentor_beta_admins` (§6).
- Kontak: `MENTOR_CONTACT_EMAIL`, alamat resmi pengelola. **Belum diisi (pending IT).** Jika kosong, halaman "Kontak & data" menyatakan bahwa alamat belum ditetapkan; permintaan penghapusan tetap tercatat.
- Market: `MENTOR_MARKET_ENABLED`, `MENTOR_MARKET_KILL` (kill switch), `MENTOR_MARKET_SCOPE`, `MENTOR_MARKET_ACCOUNT_IDS` (akun internal), `TWELVE_DATA_API_KEY`, `MENTOR_MARKET_TWELVE_MINUTE_CAP`, `MENTOR_MARKET_TWELVE_DAY_CAP`, `MENTOR_MARKET_BINANCE_MINUTE_CAP`, `MENTOR_MARKET_BINANCE_DAY_CAP`.
- Jalur lama (cadangan, tidak aktif selama beta menyala): `MENTOR_PRODUCTION_LIVE`, `MENTOR_PRODUCTION_OWNER_ID`, `MENTOR_PRODUCTION_MEMBER_IDS`.

Jangan diisi: `MENTOR_TEXT_PROVIDER` (default `openai`), `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, dan mode uji (`MENTOR_TEST_PROVIDER`, mode market mock/replay).

Perubahan env baru berlaku setelah deployment baru.

## 4. Database dan migration

- Semua migration ada di `supabase/migrations/`, diterapkan berurutan. Yang terbaru:
  - `20261203000001_beta_self_enroll`: slot beta otomatis, maksimal 7 akun aktif.
  - `20261209000001_beta_terms_and_requests`: versi ketentuan, riwayat consent, dan permintaan penghapusan akun.
- Cara menerapkan:
  - Gunakan `npx supabase db query --linked -f <file>`, lalu catat di `supabase_migrations.schema_migrations (version, name)`.
  - Jangan memakai `supabase db push` atau `supabase config push` ke Production tanpa meninjau diff. `config push` akan menimpa pengaturan Auth Production dengan nilai lokal.
- Prinsip ACL:
  - Tabel beta tertutup untuk `anon` dan `authenticated`.
  - `service_role` hanya punya hak select dan insert pada consent dan actions; tidak ada update atau delete.
  - Fungsi yang menyangkut identitas pengguna memakai `auth.uid()` dari JWT pengguna (self-enroll, admin, permintaan penghapusan). Tidak ada parameter identitas.
- Backup:
  - Ikuti backup harian paket Supabase. Cek di Dashboard → Database → Backups.
  - Sebelum setiap migration, ambil snapshot baca-saja: jumlah akun beta per status, consent, request ledger, dan `schema_migrations` terakhir.
  - Status PITR (point-in-time recovery) belum diperiksa. IT perlu mengecek paket Supabase; mengaktifkan PITR adalah keputusan pemilik.

## 5. Auth, domain dan email

- Pengaturan URL di Supabase → Authentication → URL Configuration:
  - **Site URL:** `https://ai-trading-mentor-production.vercel.app`.
  - **Redirect allow list:** harus memuat `https://ai-trading-mentor-production.vercel.app/auth/callback**`. Callback memakai query `?next=…`, jadi wildcard `**` wajib ada.
- Alur signup:
  - Server membuat user dengan `email_confirm: false`, lalu Supabase mengirim email verifikasi.
  - Pengguna mengklik tautan, membuat password, lalu login.
  - Saat login, akun otomatis mengambil slot beta bila masih ada (maksimal 7 aktif). Setelah itu pengguna menyetujui ketentuan; baru kemudian AI dapat dipakai.
- Template email Luna AI **terpasang di Production** (30 Des 2026, lewat Management API, hanya field subjek/isi; SMTP tidak diubah). Sumber:
  - Isinya ada di `supabase/templates/confirmation.html` (subjek "Verifikasi email Luna AI") dan `recovery.html` (subjek "Atur ulang password Luna AI").
  - Untuk memasang ulang: tempel di Dashboard → Authentication → Emails, atau lewat Management API (`mailer_subjects_confirmation`, `mailer_templates_confirmation_content`, `mailer_subjects_recovery`, `mailer_templates_recovery_content`).
- SMTP yang terpasang sekarang (diperiksa 9 Desember 2026 lewat Management API, tanpa membaca password):
  - SMTP kustom aktif: Gmail pribadi pemilik, port 465, nama pengirim "AI Trading Mentor", `rate_limit_email_sent` 30/jam, `mailer_otp_exp` 3600 detik.
  - Dipakai sementara untuk UAT beta. Alamat itu **bukan** kontak publik.
  - Tautan di template: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email|recovery` ke `/auth/callback` (sudah di allow list). Server memverifikasi dengan `verifyOtp`, jadi tautan bisa dibuka di browser/perangkat mana pun; Supabase tetap memeriksa token, masa berlaku dan pemakaian sekali. Bila template diganti (misalnya saat ganti SMTP), **jangan kembali ke `{{ .ConfirmationURL }}`**: tautan itu hanya berfungsi di browser yang meminta email.
  - Bila domain berubah, tambahkan `https://<domain baru>/auth/callback**` ke Redirect allow list sebelum mengganti Site URL; tanpa itu tautan email rusak.
- Penggantian ke SMTP perusahaan (tindakan IT saat handoff):
  - Ganti host, port, username, password, alamat pengirim dan nama pengirim ("Luna AI").
  - Tanpa SMTP kustom, layanan email bawaan Supabase hanya mengirim ke anggota tim organisasi Supabase. Alamat lain gagal dengan kode `email_address_not_authorized`, dan jumlah email per jam juga dibatasi.
  - Aplikasi kini menampilkan pesan jujur bila server email belum dikonfigurasi. Batas kirim tetap dijawab dengan pesan umum (catatan `auth_mail_error` di log Vercel) supaya keberadaan akun tidak terbongkar.
  - Data yang dibutuhkan dari IT: host, port (587 STARTTLS atau 465), username, password atau app password, alamat pengirim (misalnya `no-reply@<domain kantor>`), dan nama pengirim "Luna AI".
  - Domain pengirim perlu SPF, DKIM dan DMARC agar email tidak masuk spam.
  - Isi di Dashboard → Authentication → SMTP Settings. Setelah itu naikkan `rate_limit_email_sent` sesuai kebutuhan kantor; perkiraan awal 30 email per jam sudah cukup untuk beta 7 akun.
  - Password SMTP tidak boleh disalin ke repo, dokumen, tiket, atau chat; hanya diisi langsung di Dashboard.
- **Wajib, urutan penggantian SMTP** (SMTP Gmail pribadi pemilik hanya sementara untuk beta):
  1. IT mengisi SMTP perusahaan di Dashboard → Authentication → SMTP Settings (menggantikan kredensial Gmail pemilik di field yang sama).
  2. IT menguji **satu email verifikasi** (signup alamat uji baru) dan **satu email reset password** (Lupa password), masing-masing diterima dari alamat pengirim perusahaan, dan tautannya berhasil dibuka sampai password tersimpan dan login.
  3. Setelah kedua uji berhasil, pastikan tidak ada lagi kredensial SMTP pribadi di konfigurasi Supabase (host, user dan password Gmail pemilik sudah tergantikan seluruhnya).
  4. Pemilik mencabut App Password Gmail yang khusus dipakai aplikasi ini (Akun Google → Keamanan → App passwords).
  5. Catat tanggal dan hasil uji di `docs/STATUS.md`. Handover SMTP baru boleh ditandai selesai setelah langkah 1–4 terverifikasi.

## 6. Batas akses

- **Beta:**
  - Maksimal 7 akun aktif, termasuk owner dan supervisor.
  - Slot diambil otomatis setelah verifikasi email. Sakelarnya `mentor_ai_scopes.beta_self_enroll` untuk prefix `BETA`.
  - Saat penuh, pengguna mendapat pesan "beta penuh".
  - Akun yang dijeda tidak aktif kembali dengan sendirinya.
- **Admin:**
  - Admin harus memenuhi dua syarat sekaligus: UUID-nya ada di `MENTOR_BETA_ADMIN_IDS` dan barisnya ada di `mentor_beta_admins` (ditambahkan pemilik lewat SQL; skrip pemilik: `docs/sql/grant-owner-admin.sql`). Tabel ini tertutup untuk semua role API.
  - Halaman `/admin` dipakai untuk menambah akun terverifikasi, menjeda atau mengaktifkan lagi, dan melihat status consent serta permintaan penghapusan.
- **Ketentuan:**
  - Versi saat ini `beta-2` (`BETA_TERMS_VERSION` di `src/mentor/contracts/pilot.ts` sama dengan `mentor_ai_scopes.beta_terms_version`).
  - Consent versi lama tidak berlaku. Pengguna harus menyetujui ulang sebelum panggilan AI berikutnya. Riwayat consent tersimpan per versi.
  - Bila nilai di kode dan di database berbeda, AI ditahan untuk semua akun (fail-closed).
  - Mengubah teks ketentuan memerlukan migration baru yang menaikkan versi (default kolom dan baris `BETA`) bersamaan dengan konstanta di kode.
- **Internal vs eksternal:**
  - Akun internal (`MENTOR_MARKET_ACCOUNT_IDS`, saat ini pemilik dan supervisor): tutor, gambar, berita, data market (harga, skenario edukatif, aset aktif) dan chart historis.
  - Akun eksternal (signup publik): tutor, konsep, analisis gambar dan berita sesuai kuota; **tanpa** data market dan chart historis. Membuka market untuk eksternal menunggu lisensi data kantor (keputusan pemilik).
- **Market:**
  - Hanya untuk akun di `MENTOR_MARKET_ACCOUNT_IDS`. Akun lain mendapat penjelasan di UI, dan API market menolak dengan 422 `FEATURE_UNAVAILABLE`.
  - Signup tidak memberi hak data market.
- **Isolasi:** percakapan, gambar dan preferensi difilter per pemilik di server. Pengguna tidak bisa membaca data akun lain.
- **Penghapusan akun:**
  - Pengguna membuka menu akun → "Kontak & data" → "Minta penghapusan akun". Permintaan muncul di `/admin`.
  - Pengelola memproses lewat Supabase Dashboard → Authentication → Users → hapus user. Percakapan, gambar (baris), consent, slot dan permintaan ikut terhapus (cascade).
  - Catatan biaya AI (`mentor_ai_requests`, `mentor_beta_actions`) tetap tersimpan tanpa isi percakapan.
  - File gambar di Storage dibersihkan oleh `npm run cleanup:attachments` atau job pembersihan per jam.
  - Bila user pernah memiliki baris `mentor_ai_scopes` (jalur preview lama), hapus baris itu lebih dulu.

## 7. Kuota dan biaya (file persetujuan `evals/openai-approval-beta.json`)

| Batas | Nilai |
|---|---|
| Pertanyaan teks per akun | 10/hari, 100/bulan |
| Analisis gambar per akun | 2/hari, 10/bulan |
| Pencarian berita per akun | 3/hari, 30/bulan |
| Biaya per akun | USD0,50/bulan |
| Plafon bulanan semua akun (OpenAI + Brave) | USD5 (`mentor_spend_ceiling`) |
| Brave per pencarian | USD0,005 |
| Market | batas kredit Twelve Data/Binance per menit dan per hari lewat env, terpisah dari plafon USD |

Setiap panggilan berbayar direservasi sebelum request dikirim, lalu disettle dari pemakaian aktual. Reservasi yang gagal tetap dihitung. Menaikkan kuota memerlukan perubahan file persetujuan dan deployment baru (keputusan pemilik).

## 8. Rilis dan rollback

Langkah rilis:
1. Commit bersih, lalu jalankan pemeriksaan di §2.
2. Buat `git archive <SHA>` ke folder bersih.
3. Jalankan `vercel deploy --prod --skip-domain` dari folder itu. Deployment staged belum memakai domain.
4. Guard staged: `/login` 200, API tanpa sesi 401, `/admin` redirect, judul "Luna AI".
5. Smoke dengan sesi pemilik: `/api/mentor/live` dan GET market.
6. Arahkan domain: `vercel alias set <url-staged> ai-trading-mentor-production.vercel.app`.
7. Verifikasi canonical.

Migration diterapkan sebelum alias dan harus kompatibel ke depan. Catat deployment ID dan SHA di `docs/STATUS.md`.

Rollback:
- Jalankan `vercel alias set <deployment-sebelumnya> ai-trading-mentor-production.vercel.app`. Deployment saat ini dan targetnya tercatat di `docs/STATUS.md` (entri paling atas).
- Target rollback dan ketergantungannya:

  | Target | Source | Syarat sebelum alias |
  |---|---|---|
  | `dpl_BxbNChDSivdFJYpnrPrcv6fPm7Vv` | `a9bf856` | **Kembalikan dulu template email** konfirmasi dan reset ke `{{ .ConfirmationURL }}` (Dashboard → Authentication → Emails). Kode ini tidak membaca `token_hash`, jadi tautan template sekarang akan gagal. Akibatnya tautan kembali hanya berfungsi di browser yang meminta email. |
  | `dpl_7p9es6dM1zHgtwTQKgDqgxXwRuKt` | `d14bdba` | Syarat di atas, plus catatan consent berversi di bawah. |

- Maju lagi ke `a6dccf2` atau lebih baru: deploy dulu, baru pasang template `token_hash` (kode baru menerima kedua bentuk tautan).
- Migration bersifat aditif. Setelah rollback kode, matikan sakelar fitur baru bila perlu:
  ```sql
  update mentor_ai_scopes set beta_self_enroll = false where prefix = 'BETA';
  ```
  dan setel `MENTOR_SIGNUP_OPEN` kosong, lalu deploy ulang.
- Catatan untuk rollback ke deployment sebelum `20261209000001`: kode lama memanggil `mentor_beta_consent(uuid)` dengan satu argumen, padahal fungsi itu sudah diganti. Consent baru akan gagal sampai fungsi lama dibuat kembali. Akun yang sudah memberi consent tidak terdampak.

## 9. Pengujian penerimaan

Sudah lulus (bukti di `docs/STATUS.md`):
- Unit + SQL 1191 dan UI browser 6 suite; e2e auth 15/15 termasuk signup dan reset lintas browser (dua browser context), tautan salah/kedaluwarsa/terpakai, redirect same-origin; build, cek trace dan audit secret bundle bersih (30 Des).
- Production: consent ulang `beta-2` pemilik (9 Des); signup nyata akun eksternal uji sampai slot, consent, tutor dan penolakan market UI/API (10 Des); reset password nyata lintas perangkat (30 Des).
- Belum diuji di Production: verifikasi signup lintas browser (butuh akun baru; uji saat migrasi SMTP, §5 langkah 2).

Checklist IT:

- [ ] SMTP sementara (Gmail pemilik) diganti SMTP perusahaan, nama pengirim "Luna AI", SPF/DKIM/DMARC lulus, dan `rate_limit_email_sent` disetel.
- [ ] Satu email verifikasi dan satu email reset password lewat SMTP perusahaan berhasil sampai login (§5, langkah 2).
- [ ] Kredensial SMTP pribadi tidak ada lagi di konfigurasi Supabase, dan pemilik sudah mencabut App Password Gmail khusus aplikasi ini. **Handover SMTP selesai hanya setelah ketiga butir SMTP ini dicentang.**
- [x] Template email "Luna AI" terpasang (konfirmasi dan reset password), 30 Des 2026.
- [ ] `MENTOR_CONTACT_EMAIL` diisi alamat resmi, lalu dideploy ulang. (pending)
- [ ] Pemilik menjalankan `docs/sql/grant-owner-admin.sql` dan `/admin/beta` terbuka untuk akun pemilik.
- [x] (10 Des, dengan SMTP sementara; lihat STATUS) Signup nyata memakai alamat di luar tim Supabase: email diterima, verifikasi berhasil, password dibuat, slot beta diambil, consent `beta-2` diberikan, pertanyaan tutor dijawab, dan market ditolak di UI maupun API (422 `FEATURE_UNAVAILABLE`, "Data market belum tersedia untuk akun ini.").
- [ ] Beta penuh: akun ke-8 mendapat pesan penuh tanpa slot. Akun yang dijeda tidak aktif kembali.
- [ ] Permintaan penghapusan muncul di `/admin`, diproses lewat Dashboard, dan data akun hilang.
- [ ] Supervisor menyetujui ulang ketentuan `beta-2` (pemilik sudah, 9 Des; supervisor **belum**).
- [x] Tautan email berfungsi lintas browser/perangkat (30 Des 2026): e2e dua browser context untuk signup dan reset; uji nyata reset Production (diminta di browser pane, dibuka pemilik di perangkat lain, login dengan password baru). Verifikasi signup lintas browser di Production belum diuji (butuh akun baru); IT dapat mengujinya saat uji SMTP perusahaan (§5 langkah 2).
- [ ] Backup harian terlihat di Dashboard. Keputusan PITR dicatat.
- [ ] Akses Vercel, Supabase, OpenAI, Brave dan Twelve Data dipindahkan ke akun perusahaan atau ditambahkan anggota IT. Rotasi key dilakukan setelah serah terima.
- [ ] DeepSeek tetap OFF (`MENTOR_TEXT_PROVIDER` kosong).
