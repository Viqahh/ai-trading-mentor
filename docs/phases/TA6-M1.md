# TA6 M1 — keamanan dan beban (IMPLEMENTED offline, 16 Oktober 2026)

**Status: IMPLEMENTED offline (lokal), belum di cloud/Preview.** Hasil dan paket rilis: [TA6-M1-RESULT](../reviews/TA6-M1-RESULT.md). Teks di bawah adalah rancangan planning (riwayat; tabel inventaris = keadaan sebelum M1).

*Planning asli:* Rancangan konkret untuk satu keputusan owner "mulai M1". Tanpa layanan berbayar baru, tanpa semantic cache. SSO Vercel Preview hanya melindungi deployment Preview; **itu bukan authorization aplikasi** dan tidak ada di Production/publik.

## 1. Inventaris: ada vs gap (dari kode/migration/test, 16 Okt 2026)

| Area | Sudah ada (bukti) | Gap |
| --- | --- | --- |
| Autentikasi | Supabase Auth email+password; sesi diverifikasi per request lewat `auth.getUser()` (`src/mentor/storage/supabase.ts`, `src/proxy.ts`); signup publik mati (`enable_signup=false`); `?next` hanya same-origin. | Lupa password/verifikasi email (M2). Password minimal 6 karakter (config lokal) — naikkan saat signup dibuka. Nilai rate limit Auth di **cloud** belum dibaca. |
| CSRF/origin | Mutasi: Origin harus sama dengan Host; upload: Origin = `appOrigin()` persis (`src/app/api/mentor/handler.ts`). | — |
| Ownership | Semua query service memfilter `owner_id`; `ownedConversation` → `NOT_FOUND`; attachment/observation/resolution terikat `(conversation_id, owner_id)` FK. Uji negatif dua akun ada untuk GET/turn/delete conversation, upload/content/delete attachment (`tests/db/turns.test.ts`, `attachments.test.ts`, `image-turns.test.ts`). | Belum ada uji negatif dua akun untuk: retry turn milik akun lain, RESOLVE dengan `observation_id` akun lain, konfirmasi label dengan observation akun lain, `snapshots/[id]` lintas akun, `live` (consent/scope) lintas akun. |
| RLS/grant | RLS aktif tanpa policy pada semua tabel `mentor_*` (anon/authenticated ditolak walau grant muncul lagi); `revoke all` dari public/anon/authenticated; RPC hanya `service_role`. | Test otomatis yang membuktikan anon/authenticated **tidak** bisa membaca tiap tabel/RPC di cloud (saat ini hanya terbukti dari migration). |
| Secret / service role | Service role hanya di server (`src/mentor/storage/supabase.ts`); env Preview sebagai Secret; key tidak dicetak; `.vercelignore` mengecualikan `.env*`, data privat. | Audit bundle klien otomatis (string `SUPABASE_SERVICE_ROLE`, `sk-` tidak ada di `.next/static`). |
| Error/log | Error body bertipe (`code/message/retryable/request_id`); provider detail disanitasi, tanpa prompt/key/header; raw INVALID tidak disimpan untuk data nyata. | `handler.ts` mencatat `String(e)` untuk error internal — bisa memuat pesan DB/isi tak terduga; batasi ke kelas + kode. |
| Kuota | Harian per user: turn 30, upload 20, analisis gambar 10 (Postgres, atomik di claim/upload) → 429. Storage: 100 MB/user, 2 GB global. | Tidak ada batas per menit, per IP, atau global per jalur; GET/polling tanpa batas. |
| Concurrency | Satu turn PENDING per percakapan (unique index), lease 45/75 s, fencing token; `client_turn_id` + request hash idempoten; budget AI atomik (`mentor_ai_reserve`) sebelum tiap HTTP. | Tidak ada batas PENDING per user lintas percakapan, tidak ada batas global; tidak ada backpressure eksplisit (Retry-After). |
| Retensi | Draft 24 jam, SENT 30 hari, pg_cron tiap jam (terverifikasi cloud). | Retensi percakapan/turn tanpa batas (sampai dihapus user); ekspor/hapus akun belum ada. |
| Cache | Observation cache per snapshot + versi observer/schema/provider/model (D-61, `observationMatches`). Provider prompt cache = OpenAI, hanya telemetri. | Bila response/semantic cache kelak dibuat: lihat §5. |

## 2. Matriks rate limit per jalur (kandidat, akan diuji)

Mekanisme: satu tabel Postgres counter fixed-window + satu RPC atomik `mentor_rate_hit(p_key, p_window_s, p_limit)` (service_role), dipanggil di `handler.ts` sebelum service. Tanpa Redis. IP hanya dari header yang diset Vercel (`x-vercel-forwarded-for`/`x-real-ip`), bukan `x-forwarded-for` mentah; lokal = `127.0.0.1`. Penolakan → 429 `RATE_LIMITED` + `Retry-After`, **sebelum** claim/kuota/provider.

| Jalur | Kunci | Batas kandidat | Alasan |
| --- | --- | --- | --- |
| Login / reset password (Supabase Auth) | IP (bawaan Supabase) | `sign_in_sign_ups` 30/5 mnt/IP, email 2/jam (lokal); cloud: verifikasi lalu set eksplisit | Brute force; bukan route app |
| `POST …/turns` (generation + retry) | user | 6/menit, 60/jam; + kuota harian yang ada | Biaya AI; retry dihitung sama |
| | IP | 20/menit | Banyak akun dari satu IP |
| | global | 60/menit per deployment | Lindungi budget + provider |
| `POST …/attachments` (upload) | user | 5/menit; kuota harian 20 tetap | CPU sharp + storage |
| | IP | 15/menit | |
| `GET …/conversations/:id` (baca/polling) | user | 60/menit | UI poll 2 s ≈ 30/menit per tab aktif |
| `POST /api/mentor/live`, consent | user | 10/menit | Murah, tapi mengubah state |
| `GET attachments/:id/content` | user | 60/menit | Byte gambar |

## 3. Concurrency, timeout, backpressure, idempotensi
- **Per user lintas percakapan:** maks 2 turn PENDING dengan lease hidup; dicek di `mentor_claim_turn` (atomik, satu transaksi) → `TURN_ACTIVE` 409/429 + Retry-After, tanpa kuota/provider.
- **Global:** maks 10 turn PENDING per deployment (kandidat; ukur dari load test). Di atas itu 429 cepat, bukan antre.
- **Timeout:** deadline attempt yang ada (image 60 s, text 30 s), SDK retry 0, tanpa fallback; lease menutup attempt mati.
- **Idempotensi:** pertahankan `client_turn_id` + request hash; retry dengan input sama tidak membuat call baru bila COMPLETED; rate limit menghitung retry.
- **Budget:** reservasi atomik per HTTP tetap sumber kebenaran biaya; rate limit hanya lapisan depan.

## 4. Ownership — uji negatif dua akun yang ditambahkan
Akun A memiliki percakapan/gambar/observasi; akun B (sesi sah) mencoba: GET conversation, POST turn, retry turn A, RESOLVE dengan `observation_id` A, konfirmasi label dengan observation A, GET/DELETE attachment A, GET content A, GET snapshot A, delete conversation A, consent/scope A. Semua → `NOT_FOUND`/`CONTEXT_CHANGED` tanpa perubahan baris, tanpa kuota, tanpa provider call (provider tiruan menghitung 0). Plus anon/authenticated langsung ke PostgREST/RPC dengan anon key → ditolak untuk setiap tabel/RPC `mentor_*`.

## 5. Isolasi cache (bila kelak dibuat)
Kunci wajib memuat owner (atau hanya konten publik yang direview), versi prompt/knowledge/observer/model, preferensi, dan tidak boleh untuk turn dengan gambar, history, pending atau konfirmasi. Invalidasi = perubahan versi mana pun. Retensi mengikuti data sumber. Ragu = miss; miss berjalan normal. Semantic cache tetap ditunda (D-68).

## 6. Rencana load test (provider tiruan, lokal)
- `next start` + Supabase lokal + `MENTOR_TEST_PROVIDER=1`; skrip Node (fetch + pool, tanpa dependency baru) di `.scratch`/`evals`.
- Skenario: (a) 20 user × 1 turn bersamaan; (b) 1 user × 10 turn lintas percakapan; (c) burst 100 GET polling; (d) 30 upload kecil; (e) overload global 50 turn.
- Ukur p50/p95 latency per jalur, jumlah 2xx/409/429, Retry-After.
- **Bukti penolakan tanpa AI:** counter provider tiruan dan ledger `mentor_ai_requests` tidak bertambah untuk request yang ditolak; kuota harian tidak terpakai oleh 429.
- Hasil dicatat dengan versi commit; bukan klaim kapasitas Vercel/OpenAI nyata.

## 7. Release gate sebelum signup/publish publik
1. Matriks §2 + concurrency §3 aktif dan teruji (unit/DB/E2E + load test §6).
2. Uji negatif dua akun §4 dan uji anon RLS lolos.
3. Audit bundle klien tanpa secret; log error tanpa isi data.
4. Nilai rate limit Supabase Auth cloud dibaca dan diset; password policy dinaikkan; verifikasi email + reset password (M2).
5. Kill switch AI + budget per user (bukan hanya per scope tester) untuk pengguna baru.
6. Keputusan owner untuk Production; SSO Preview tidak dihitung sebagai kontrol akses.
