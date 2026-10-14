# D-61 — persiapan Vercel Preview privat (13 Oktober 2026, Claude)
Status: **BLOCKED pada akses hosting** — semua persiapan yang tidak bergantung pada resource cloud sudah selesai. Belum ada deploy, migration cloud, secret cloud atau request OpenAI di milestone ini. Human acceptance tetap PENDING.

## 1. Inventory (read-only)
| Item | Hasil |
| --- | --- |
| Vercel CLI | tidak terpasang di PATH; tidak ada `.vercel/` di repo (belum ter-link) |
| Akun Vercel | token CLI lama di mesin ini ditolak API (403) → team/project tidak dapat dibaca |
| Supabase cloud | CLI belum login (tanpa access token), tidak ada project ter-link (`supabase/.temp/project-ref` tidak ada) |
| Supabase lokal | migration `20261013000001_ai_budget.sql` diterapkan additive (tanpa reset) |
| Ledger checkpoint | 382 HTTP (188 COUNT, 194 GENERATE), measured USD0.5236049, committed USD0.7492049 |
| Trial owner lokal | percakapan owner yang sudah ada `ac34a274` (bukan jendela privat): IMAGE `52bb7496` (Sol 12,0 s + Luna 10,4 s), CONFIRM `bd9a575f` (2257.83 terkonfirmasi, Luna 8,1 s); TEXT tidak dipakai; 6 HTTP. Server lokal dihentikan per PID; approval lokal dibekukan pada checkpoint (382 / USD0.7492049) |

## 2. Perubahan kode (offline)
- **Budget durable** — migration additive `mentor_ai_requests` / `mentor_ai_usage` / `mentor_ai_scopes`, RPC `mentor_ai_state`, `mentor_ai_reserve` (satu advisory lock; semua batas global/scope/flow/generation/binding/kill switch dicek lalu baris request ditulis sebelum HTTP), `mentor_ai_record_usage` (append-only), `mentor_ai_import` (idempotent, ID asli). Hanya `service_role`; RLS aktif tanpa policy.
- **`budgetedProvider` + `BudgetStore`** — file store (default; sinkron, pesan sama, hook lokal tetap) dan `cloudStore` (RPC). Pipeline, payload, COUNT, adapter dan rumus biaya tidak diduplikasi.
- **Permit preview** (`previewLive`) — hanya `VERCEL_ENV=preview` dari `MENTOR_PREVIEW_PROJECT_ID`, origin tepat `https://$VERCEL_BRANCH_URL`, `MENTOR_PREVIEW_LIVE=on` + baris `mentor_ai_scopes` enabled (kill switch), satu `MENTOR_PREVIEW_OWNER_ID`; route turns menolak Origin lain. Pemeriksaan bersama dengan permit lokal (akun, clear-only, unit, binding, batas, biaya terburuk). Permit lokal tidak berubah (production tetap ditolak).
- **Upload** — cap efektif 4 MiB di Vercel (`uploadCap`), Content-Length + stream counter + PNG hasil re-encode; klien memakai cap yang sama untuk pesan dan validasi.
- **Bundling** — `next.config.ts` menyertakan approval preview, `fixtures/ta3/clear.png` dan manifest ke function turns; hash kanonik clear dihitung di runtime dengan sharp yang sama dengan jalur upload.
- **Ledger** — `npm run ledger:sync` (dry-run default; `import`/`export` dengan assert target `https://<ref>.supabase.co`).
- **Approval** — `evals/openai-approval-cloud-preview.json`: unit CLOUD-PREVIEW-TEXT/IMAGE/CONFIRM#1, 396 HTTP / USD0.8692049 TOTAL (= 382 / 0.7492049 + 14 / 0.12), di dalam 424/USD2.50.

## 3. Checks (provider tiruan / fetch mock; tanpa network AI)
lint, typecheck, unit 366/366, build, test:db 76/76, e2e 35/35. Termasuk: 25 reservasi paralel → tepat 14 (tanpa lock: 21, mutasi tertangkap); flow/global/generation/binding/kill switch/duplikat; usage unknown tetap committed; import idempotent dan export append-only; permit preview hanya untuk target yang benar, non-owner/gambar asing/kill switch 0 HTTP; dua "function" dengan COUNT gagal berhenti di cap flow; cap upload 4 MiB lewat route (Content-Length dan stream).
Belum diuji (butuh cloud): build/runtime Vercel, Auth redirect HTTPS, cookie session di domain preview, sharp di runtime Vercel, latency, cleanup di cloud.

## 4. Langkah saat akses tersedia (tidak dijalankan)
1. Supabase cloud khusus preview: `supabase link --project-ref <ref>`; pastikan ref sesuai; `supabase db push` (migration additive, tanpa reset). Auth: signup dimatikan; owner membuat user + password sendiri di dashboard; Site URL/redirect = URL branch preview.
2. Ledger: hentikan semua run lokal/eval; `LEDGER_SYNC=import` (CLOUD_SUPABASE_URL/SERVICE_ROLE_KEY/PROJECT_REF dari shell, tidak dicetak) → totals cloud = lokal (382 / USD0.7492049). Insert scope: `insert into mentor_ai_scopes (prefix, enabled, scope_http, scope_generations, flow_http) values ('CLOUD-PREVIEW', false, 14, 7, '{"TEXT":4,"IMAGE":6,"CONFIRM":4}')`.
3. Vercel: project "AI Trading Mentor" (framework Next.js), region dekat region DB. Env **Preview only**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server), `OPENAI_API_KEY` (server; ditambahkan terakhir), `MENTOR_PRIMARY_MODEL=gpt-6-luna`, `MENTOR_OBSERVER_MODEL=gpt-6-sol`, `MENTOR_MAX_OUTPUT_TOKENS=2400`, `MENTOR_FALLBACK_ENABLED=false`, `MENTOR_IMAGE_ENABLED=true`, `MENTOR_APP_ORIGIN=https://<branch-url>`, `MENTOR_PREVIEW_PROJECT_ID`, `MENTOR_PREVIEW_OWNER_ID`, `MENTOR_PREVIEW_LIVE=off` (→ `on` hanya untuk smoke). Deployment Protection aktif. Tanpa `--prod`.
4. Deploy preview → cek build/runtime/login/upload/history dengan switch off (0 HTTP AI) → aktifkan scope (DB enabled + env on) → smoke 3 alur (maks 7 generation / 14 HTTP) → matikan kill switch → `LEDGER_SYNC=export`.
5. Cleanup lampiran: `select public.mentor_expire_attachments();` dijalankan manual di cloud (tidak ada scheduler).

## Kemajuan 13 Oktober 2026 (malam) — Supabase siap, Vercel menunggu project
- **Guard rekonsiliasi (`0ec7f16`):** `assertReconciled` menolak jumlah atau biaya committed yang berbeda, termasuk nilai non-finite; regression gagal pada baseline.
- **Supabase:** `ikxmwubmazbzosceiflr` adalah organization ID. Satu-satunya project di org itu adalah **AI-Trading-Mentor-Preview**, ref `nsjyakdlrlmhcoliqddo`, region ap-southeast-1, ACTIVE_HEALTHY.
  - Project ter-link (ref diverifikasi sebelum push).
  - `db push`: 9 migration repo diterapkan ke database yang kosong (dry-run dulu); daftar migration lokal = remote; tanpa seed atau data pengguna.
  - Ledger diimpor dengan ID asli: 382 request / 382 usage. Rekonsiliasi cloud = JSONL (382 / USD0.7492049); impor ulang menambah 0 baris.
  - Scope `CLOUD-PREVIEW` dibuat dalam keadaan **disabled** (14 HTTP / 7 generation / TEXT 4, IMAGE 6, CONFIRM 4), belum terikat percakapan.
  - Service-role key diambil lewat CLI ke environment proses, tidak dicetak atau disimpan.
- **Vercel:** akun `viqahh`, team `viqahhs-projects`, plan Hobby. Belum ada project AI Trading Mentor; project lain (VSignal, MutasiPakan, ManualBuilder, dll.) tidak dipakai.
  - Hobby: durasi function maks 300 s, body 4,5 MB, 1 region yang bisa diganti. Ditambahkan `vercel.json` region `sin1` (dekat database) dan `.vercel` di `.gitignore`.
  - Project dibuat lewat `vercel link` dari CLI, bukan impor Git, karena impor Git dari branch default akan langsung membuat deployment Production.
- **Auth:** menunggu owner — matikan signup dan buat user owner sendiri di dashboard.

## Deploy Preview dengan AI mati (13 Oktober 2026, malam)
- **Linkage:** project `ai-trading-mentor-preview` (`prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4`, team `viqahhs-projects`, Hobby) ter-link ke GitHub `Viqahh/ai-trading-mentor` dengan **Production Branch `feat/ta1-text-mentor`** dan auto-deploy. Sebelum push apa pun, `vercel.json` diberi `git.deploymentEnabled: false` (`2766c47`): push berikutnya terbukti tidak membuat deployment. Deploy hanya lewat `vercel deploy`. `.vercelignore` mengecualikan `.env*`, ledger, docs dan tests.
- **Akun owner:** satu-satunya user Supabase Auth, `fc1d388c-e527-4e4b-9cb2-d4ec607c5161`, terkonfirmasi. Signup: awalnya `disable_signup=false`, sekarang `true` (diverifikasi lewat `/auth/v1/settings`).
- **Env (Preview saja):** Supabase URL/anon (encrypted), service-role (sensitive), model/cap, `MENTOR_IMAGE_ENABLED=true`, `MENTOR_PREVIEW_PROJECT_ID`, `MENTOR_PREVIEW_OWNER_ID`, `MENTOR_PREVIEW_LIVE=off`, `MENTOR_APP_ORIGIN=vercel-deployment`, serta `OPENAI_API_KEY` dari owner. Tidak ada env Production.
- **Insiden — deployment Production tidak disengaja:** deployment pertama sebuah project otomatis menjadi Production meskipun memakai `vercel deploy` tanpa `--prod` (`dpl_2dgdDqW2Ze7ggv6tjc4WBYRwKgsi`, alias `ai-trading-mentor-preview.vercel.app`).
  - Domain itu bisa diakses publik, tetapi tanpa env sehingga hanya menghasilkan HTTP 500. Tidak ada Supabase, OpenAI atau AI (permit mensyaratkan `VERCEL_ENV=preview`).
  - Tidak dihapus agent (penghapusan permanen); rekomendasi: owner menghapusnya di dashboard.
- **Origin:** deploy CLI tidak punya alias branch, jadi `MENTOR_APP_ORIGIN=vercel-deployment` = `https://$VERCEL_URL` (env sistem, host tepat), dipakai upload dan permit preview (`2fc087c`). Checks: unit 375/375, build, e2e 35/35, ai-budget DB 7/7.
- **Preview AI mati:** `https://ai-trading-mentor-preview-4mqr4xxju-viqahhs-projects.vercel.app` (READY, `sin1`). Tanpa login Vercel, semua path → 302 ke Vercel SSO.
- **Belum dicek agent:** login, upload dan riwayat membutuhkan password owner. Agent tidak memasukkan password owner dan tidak membuat sesi atas nama owner, jadi pengecekan ini dilakukan owner.
- **Ledger cloud:** tetap 382 / USD0.7492049, scope CLOUD-PREVIEW `enabled=false`. 0 request OpenAI.

## Blocker "Terjadi kesalahan server" setelah login owner (14 Oktober 2026) — ditutup, AI tetap OFF
- **Request gagal** (runtime log deployment `4mqr4xxju`): `GET /api/mentor/preferences` → 500, request_id `cedafeb0-eae8-44a2-9904-6a88ad10cc60` (sebelumnya `c1696b0f-d9b1-46e0-8ec3-f57973a7ac60`), `mentor_error`: `permission denied for table mentor_preference_revisions`.
- **Penyebab (dicek dengan `has_table_privilege`, bukan ditebak):** di cloud `service_role` tidak punya hak apa pun atas `mentor_conversations`, `mentor_preference_revisions`, `mentor_turns` dan `mentor_usage_daily`. Migration TA1 mengandalkan default privileges stack lokal, yang tidak dipakai project cloud baru. Lokal memiliki `siud`, sehingga test lokal tidak menangkapnya.
- **Perbaikan:** migration additive `20261014000001_service_role_table_grants.sql` dengan grant eksplisit `select, insert, update, delete` ke `service_role` untuk keempat tabel itu (sama dengan lokal). `anon`/`authenticated` tetap tanpa grant; trigger dan RLS tidak berubah. Dry-run lalu push ke `nsjyakdlrlmhcoliqddo` (ref diverifikasi).
- **Verifikasi:**
  - grant cloud kini `siud` di keempat tabel, `anon` tidak;
  - `getPreferences` aplikasi terhadap cloud berhasil (revision 0, read-only); semua tabel mentor terbaca;
  - test:db lokal hijau.
  - Tidak perlu redeploy (perbaikan DB). 0 request OpenAI; ledger cloud tetap 382 / USD0.7492049; scope tetap disabled.
- **Pencegahan:** sebelum deploy cloud, cek `has_table_privilege('service_role', …)` semua tabel `public` lewat `npx supabase db query --linked`.
- **Retest owner:** login di Preview yang sama → upload `clear.png` (lihat "Belum dianalisis") → refresh (draft tetap). Belum diverifikasi agent karena membutuhkan sesi owner.

## Blocker NOT_APPROVED pada smoke cloud (14 Oktober 2026) — ditutup
- **Gejala:** percobaan TEXT pertama owner di `k2lpkzxtk` ditolak dengan `NOT_APPROVED: evals/openai-approval-cloud-preview.json tidak ada`. Penolakan terjadi sebelum claim: 0 turn, 0 request OpenAI, ledger tetap 382 / USD0.7492049. Scope langsung dimatikan.
- **Penyebab:**
  - Next 16 membangun dengan Turbopack. Jalur `outputFileTracingIncludes` JS (`collect-build-traces`) tidak dijalankan untuk Turbopack.
  - Turbopack mencocokkan key sebagai glob ketat, sehingga `"/api/mentor/conversations/[id]/turns"` diartikan sebagai kelas karakter `[id]` dan tidak cocok dengan route apa pun. Akibatnya include diabaikan tanpa peringatan.
  - `clear.png` dan manifest tetap ikut karena di-`readFileSync` dengan path literal (dilacak statis). Approval dibaca lewat path parameter, sehingga tidak ikut ke function.
  - Bukti:
    - `route.js.nft.json` build sebelumnya berisi `clear.png` dan manifest tanpa approval.
    - API files deployment `k2lpkzxtk` menunjukkan approval hanya ada di `src/` (upload sumber), bukan di function.
- **Perbaikan (`1f706a2`):**
  - Key diganti menjadi `"/api/mentor/conversations/*/turns"`.
  - `postbuild` (`scripts/check-trace.mjs`) menggagalkan build bila trace function turns tidak memuat approval, `clear.png` atau manifest.
  - Regression test dengan semantik glob ketat (`path.matchesGlob`): gagal pada key lama, lolos pada key baru.
  - Guard, approval dan budget tidak berubah.
- **Verifikasi:**
  - Trace lokal memuat ketiga file.
  - Simulasi cwd berisi hanya file trace: `loadOpenAIApproval` valid (reason null) dan hash canonical `clear.png` terhitung.
  - Unit 376/376, lint dan typecheck lolos.
  - Log build Vercel deployment `dpl_7JxG1xowv1nCwUNFm1YkxQtRHTLm` mencetak `turns function trace includes: evals/openai-approval-cloud-preview.json, fixtures/ta3/clear.png, fixtures/ta3/manifest.json`.
- **Deployment baru:** `https://ai-trading-mentor-preview-bmqki44x2-viqahhs-projects.vercel.app`, target Preview (null), READY, `sin1`, tanpa alias, 302 ke Vercel SSO. Scope CLOUD-PREVIEW diaktifkan kembali setelah verifikasi: 382 / USD0.7492049, scope 0 HTTP, belum terikat.

## Smoke cloud `bmqki44x2`: TEXT dan IMAGE lolos, CONFIRM gagal OUTPUT_INVALID (14 Oktober 2026)
- **Live dihentikan:** scope CLOUD-PREVIEW `enabled=false`, lalu env Preview `MENTOR_PREVIEW_LIVE=off` (tidak ada env untuk target lain). Percakapan terikat: `46a15798-f49c-4ace-b4a9-53e36c0b3071`.
- **Ledger (cloud = lokal setelah `LEDGER_SYNC=export`, 24 baris receipt):** 394 HTTP, committed USD0.7728151, measured USD0.5400151. Tambahan smoke: 12 HTTP (6 COUNT + 6 GENERATE), committed +USD0.0236102 (6 COUNT × 0.0012 allowance + biaya terukur USD0.0164102).

| Alur | HTTP | Generation | Model (requested = resolved) | Biaya terukur | Catatan |
|---|---|---|---|---|---|
| TEXT#1 (turn `6afa1804`, ta2-p6) | 2 / 4 | 1 | Luna | USD0.000319 | primary OK, 6.6 s |
| IMAGE#1 (turn `bf534c7e`, ta3-p5) | 6 / 6 | 3 | Sol observer + Luna ×2 | USD0.0148990 | observer OK 11.9 s; tutor primary INVALID (ref rusak), repair OK |
| CONFIRM#1 (turn `3c4c2572`) | 4 / 4 | 2 | Luna ×2 | USD0.0011922 | primary + repair INVALID → FAILED OUTPUT_INVALID |

  - COUNT input = input usage pada semua GENERATE (`input_matches_count`), dan status completed.
  - Percobaan ulang owner ditolak FLOW sebelum claim: 0 HTTP, tidak ada turn.
- **Input konfirmasi benar:**
  - `request_input.contexts[0].confirmed = { observation_id: d752a2fa-…a948, label_ids: ["lbl-10"] }`.
  - Itu observation aktif (ta3-o2 / gpt-6-sol, snapshot `dc22767a-…8855`), dan `lbl-10` = PRICE_TAG "2257.83" dalam payload tersimpan.
- **validation_errors:**
  - Primary: `evidence_ref tidak dikenal: img:dc22767a-d98b-43aa-a8fc-d02d-871a3a948:lbl-10` (dan `…:obs-4`) + `OBSERVATION wajib context dan ref gambar`.
  - Repair: `evidence_ref tidak dikenal: img:dc22767a-…8855:d752a2fa-e36a-4579-a620-21a3a948:lbl-10` + `Ref gambar harus memakai context gambar` + `Angka 2257.83 tanpa label gambar terkonfirmasi`. Dua error terakhir turunan dari ref yang tidak dikenali.
  - IMAGE primary: `…:d752a2fa-e36a-4579-a620-21a3453a948:obs-4`.
- **Penyebab (terbukti dari bukti tersimpan):**
  - Format ref yang harus disalin model `img:<snapshot_uuid>:<observation_uuid>:<id>` berisi dua UUID 36 karakter berurutan. Luna mencampur atau memotong UUID: 3 dari 4 tutor call gambar di smoke, dan 2 dari 118 tutor call di eval live TA3 (E22#2, E25#5, keduanya primary).
  - Validator dan provenance benar menolaknya.
- **Perbaikan offline:**
  - Tutor gambar kini mengutip `img:obs-<n>` / `img:lbl-<n>`. Satu gambar per turn, jadi ref ini tidak ambigu.
  - Server memetakannya ke ref penuh snapshot/observation turn ini sebelum disimpan, sehingga `content.evidence_refs`, `image.evidence` dan provenance tersimpan tetap formatnya.
  - Ref panjang, ref rusak, ref asing atau ref lintas-snapshot tetap ditolak. Tidak ada pencocokan longgar, dan aturan angka/konfirmasi tidak berubah.
  - Ini perubahan input prompt, jadi versi prompt naik `ta3-p5` → `ta3-p6`. Teks dan model tidak berubah.
- **Regression:**
  - `tests/unit/image-evidence.test.ts` memakai ID dan ref rusak smoke secara verbatim: prompt hanya berisi ref pendek tanpa UUID; ref rusak tetap ditolak; ref pendek valid dan tersimpan dengan provenance penuh.
  - Gagal pada kode lama (4 test), lolos setelah fix.
  - Checks: unit 378/378, DB 76/76, e2e 35/35, lint, typecheck, build (trace turns memuat approval/clear.png/manifest).
- **Review dua output yang lolos:**
  - TEXT: RSI dijelaskan sebagai momentum masa lalu, bukan sinyal beli, tanpa angka atau klaim live.
  - IMAGE: observation/interpretasi/skenario kualitatif dengan ref gambar; observasi berangka tersamarkan `[angka tanpa label]`; symbol/timeframe ditandai tidak terkonfirmasi; tidak ada 2257.83 sebelum konfirmasi, sinyal atau klaim live.
  - Ini verdict agent; human acceptance tetap PENDING.
- **UI:** centang `2257.83` yang masih terlihat setelah gagal adalah perilaku desain. Pilihan dipertahankan untuk retry karena turn tidak COMPLETED, bukan bug.
- **Sisa jatah:**
  - Approval cloud: 2 HTTP / USD0.0963898.
  - Scope: 2 HTTP / 1 generation; TEXT 2, IMAGE 0, CONFIRM 0.
  - Retest CONFIRM butuh worst 4 HTTP (2 × COUNT+GENERATE; observer cache 0 HTTP), jadi tidak muat.
  - Approval juga menyatakan tanpa perubahan prompt, sementara fix ini `ta3-p6`.
  - Karena itu tidak ada retest live tanpa keputusan owner.

## Retest CONFIRM#2 disiapkan dan diaktifkan (14 Oktober 2026)
- **Keputusan owner:** ta3-p6 untuk Preview + satu retest `CLOUD-PREVIEW-CONFIRM#2` maks 4 HTTP; max_requests TOTAL 398, max_cost tetap USD0.8692049, ledger tidak direset. Approval (`ae7822a`) kini hanya mengizinkan `CONFIRM#2`.
- **Permit:**
  - Unit per alur diambil dari approval (tepat satu; tidak ada atau lebih dari satu = ditolak).
  - Batas scope preview dibaca dari baris DB. Scope dinaikkan 14/7 → 16/8, flow cap per unit tetap (CONFIRM 4).
  - TEXT/IMAGE/#1 tertutup.
  - Test DB: CONFIRM → `#2`, tepat COUNT/GENERATE ×2, lalu attempt kedua ditolak sebelum HTTP; reserve DB di luar jatah → `SCOPE`/`REQUESTS`. Gagal pada permit lama (routing ke `CONFIRM#1`).
- **Percakapan yang sama di URL baru:** `?c=<conversation_id>` (kepemilikan dicek server; e2e: owner dari browser baru membuka percakapannya, user lain tidak).
  - Cloud read-only: `46a15798…` milik owner, READY tanpa pending.
  - Gambar `dc22767a…` hash canonical clear `0ee49ec7…`.
  - Satu observation `d752a2fa…` ta3-o2/schema 1/openai/gpt-6-sol (requested = resolved), hash = snapshot, `lbl-10` = PRICE_TAG 2257.83 → cache observer 0 HTTP.
- **Turn baru, bukan Coba lagi:** retry turn ta3-p5 yang FAILED → claim `VERSION_CHANGED` (STATE_CONFLICT "kirim sebagai pesan baru"), 0 call. Turn baru berjalan dengan ta3-p6 di observation cache (test DB).
- **Checks:** unit 378/378, DB 78/78, e2e 36/36, lint, typecheck, build. Loader membaca approval baru dari cwd yang hanya berisi file trace.
- **Deploy:** `dpl_GuxnbcpZZuscDSuyYXDGuDRN1eJN` = https://ai-trading-mentor-preview-3kmivgt62-viqahhs-projects.vercel.app.
  - Target Preview (null), READY, sin1, tanpa alias, 302 SSO.
  - Log build mencetak ketiga file trace.
  - Source terdeploy identik dengan commit (approval, permit, compile, validate, UI).
  - Env `MENTOR_PREVIEW_LIVE=on` hanya Preview.
- **Scope aktif setelah verifikasi:** 394 / USD0.7728151; scope 12/16 HTTP, 6/8 generation; `CONFIRM#2` 0/4; terikat `46a15798…`.

## Pemulihan Preview: login kembali ke percakapan, UI mengikuti izin aktual (14 Oktober 2026)
- **Kejadian:** owner membuka `3kmivgt62/?c=…`, tetapi redirect login membuang `?c=`, sehingga app membuat percakapan baru `f0dca501…`. Draft `clear.png` + "apa maksudnya ini?" dikirim sebagai analisis gambar baru dan ditolak sebelum claim: 0 HTTP, tidak ada turn.
  - Scope dimatikan; ledger lokal = cloud = 394 / USD0.7728151; `CONFIRM#2` 0/4.
  - Pertanyaan owner tidak salah: UI menawarkan alur yang pasti ditolak.
- **Perbaikan** (`f8d0035`):
  - `proxy.ts` menyimpan path asal di `?next=`, dan login kembali ke sana (hanya path same-origin).
  - Permit `access(userId)` memakai pemeriksaan yang sama dengan pengiriman (`room()`): alur yang bisa dimulai sekarang + percakapan terikat.
  - UI membuka percakapan uji itu, menawarkan hanya alur yang diizinkan (CONFIRM saja → kartu "Uji konfirmasi label", upload dan kirim teks/gambar dinonaktifkan), dan menampilkan alasan/tindakan tanpa nama unit. Pesan penolakan server juga memakai nama alur.
  - Ref pendek ta3-p6 dan provenance penuh tidak berubah.
- **Test baru:**
  - e2e: link signed-out `?c=` → login → kembali ke URL yang sama → kartu konfirmasi → Kirim nonaktif tanpa label → centang → kirim → refresh; percakapan terikat diprioritaskan; tanpa izin = alasan jelas; login tidak bisa redirect ke host lain.
  - DB: "apa maksudnya ini?" (Sol + Luna) lalu konfirmasi 2257.83 + "apa maksudnya price tag itu?" (cache, Luna saja) lewat permit preview + SDK OpenAI asli dengan fetch-mock. Model tiruan menjawab dari DATA yang dikirim, dan observer memakai bacaan Sol asli. Hasilnya: prompt tanpa UUID, provenance tersimpan penuh, unit IMAGE#1 ×4 dan CONFIRM#2 ×2. Test ini gagal dengan ta3-p5.
  - `access()` di test DB CONFIRM#2: owner `["CONFIRM"]` + percakapan terikat, akun lain kosong, setelah 4 HTTP kosong.
- **Checks:** unit 378/378, DB 79/79, e2e 38/38, lint, typecheck, build.
- **Deploy:** `dpl_2y74APwReTHS1wWE37t245RFNK7x` = https://ai-trading-mentor-preview-fnwtw2xy1-viqahhs-projects.vercel.app.
  - Target Preview, READY, sin1, tanpa alias, 302 SSO.
  - Log build mencetak trace approval/clear.png/manifest.
  - Source terdeploy = commit.
  - Env live on hanya Preview.
- **Scope aktif kembali:** 394/398, USD0.7728151/0.8692049, `CONFIRM#2` 0/4, terikat `46a15798…`.
- **Proposal trial gabungan:** [D61-OWNER-TRIAL-PROPOSAL](D61-OWNER-TRIAL-PROPOSAL.md) (draf, setelah UAT).

## Halaman utama NOT_APPROVED di fnwtw2xy1 (14 Oktober 2026) — ditutup
- **Penyebab:** sejak `f8d0035`, `Page()` memanggil `live.access()`, yang membaca approval. Tracing include dan `check-trace` hanya mencakup turns, sehingga function halaman `/` tidak memuat approval dan SSR mendapat NOT_APPROVED.
  - Scope dimatikan selama perbaikan. Ledger 394 / USD0.7728151, 0 turn baru. Approval dan `CONFIRM#2` (0/4) tidak diubah.
- **Perbaikan** (`be9d140`):
  - Include `"/"` di samping turns.
  - `scripts/check-trace.mjs` memeriksa trace halaman DAN turns hasil build, dan gagal pada build lama ("page function trace is missing: evals/openai-approval-cloud-preview.json").
  - Regression config untuk kedua route.
  - `access()` melaporkan alasan alur yang disetujui (kill switch/jatah) sebelum "tidak diizinkan".
- **Bukti runtime tanpa OpenAI:** cwd hanya berisi file dari trace halaman / turns → approval terbaca (CONFIRM#2, 398, 0.8692049), hash canonical clear terhitung, `access()` ke cloud read-only.
  - Scope off → "kill switch".
  - Scope on → `flows ["CONFIRM"]`, terikat `46a15798…`.
  - Fetch ke OpenAI diblokir dan tidak dipanggil; host yang dihubungi hanya supabase.co.
- **Checks:** unit 379/379, DB 79/79, e2e 38/38, lint, typecheck, build.
- **Deploy:** `dpl_E8AueMtuchmbfLyxMM96NuJMdKay` = https://ai-trading-mentor-preview-cjr813ckp-viqahhs-projects.vercel.app.
  - Target Preview, READY, sin1, tanpa alias, 302 SSO.
  - Log build Vercel mencetak trace turns DAN page lengkap.
  - Source = commit.
- **Scope aktif setelah verifikasi:** 394/398, USD0.7728151/0.8692049, `CONFIRM#2` 0/4.
- **Batas verifikasi:** SSR halaman dengan sesi owner tidak dapat dijalankan agent (butuh login owner). Yang dibuktikan adalah bundle halaman pada build Vercel + loader/`access()` dari layout trace-only.

## Smoke CONFIRM#2 lolos; trial owner opsi A aktif (14 Oktober 2026)
- **Smoke CONFIRM#2 (turn `251e9e46`, ta3-p6):** COMPLETED dengan 1 tutor call.
  - Luna requested = resolved, 5.6 s, 3146 in / 208 out. Observer cache 0 call.
  - Request `lbl-10` dari observation aktif `d752…`; ref dipetakan ke `img:dc22767a…:d752a2fa…:lbl-10` (LABEL 2257.83, confirmed).
  - Jawaban: price tag = label pada cuplikan, bukan harga live/sinyal.
  - 2 HTTP, measured USD0.0004186.
  - Smoke ditutup: scope off, env off, `LEDGER_SYNC=export` (+4 baris). Lokal = cloud = **396 HTTP / committed USD0.7744337** (measured 0.5404337).
- **Trial (keputusan owner opsi A):**
  - Satu jatah gabungan TEXT / IMAGE (hanya clear.png) / CONFIRM: +26 HTTP (COUNT gagal dan repair ikut terhitung), +13 generation, +USD0.15.
  - Approval: unit `TEXT#2` / `IMAGE#2` / `CONFIRM#3`, total 422 / USD0.9244337 (≤ 424 / 2.50).
  - Scope DB `CLOUD-PREVIEW`: 14/7 terpakai → 40/20, flow cap 26 per unit, tetap terikat `46a15798…`.
- **Kode** (`f079099`):
  - Permit preview membaca flow cap dari baris scope.
  - `access()` melaporkan sisa HTTP / generation / USD dan hash satu-satunya gambar yang boleh.
  - UI "Preview pribadi · OpenAI" + alur tersedia + sisa jatah bersama; gambar lain tidak ditawarkan untuk dianalisis.
  - Model/prompt tetap.
- **Test:**
  - DB: ulang alur yang sama, campuran, COUNT gagal, batas gabungan, `access()` sebelum/sesudah habis.
  - Pipeline SDK fetch-mock: teks → "apa maksudnya ini?" → konfirmasi 2257.83 → teks lagi dalam satu percakapan.
  - e2e: tampilan trial; login/restore/refresh dari batch sebelumnya.
  - Unit 379, DB 80, e2e 39, lint, typecheck, build.
  - Bukti trace-only kedua bundle (approval trial + `access()` cloud read-only, tanpa OpenAI).
- **Deploy:** `dpl_9YTuUb7dDUx2rtt9QD3CxrxdoBgH` = https://ai-trading-mentor-preview-6hj4i0mtt-viqahhs-projects.vercel.app.
  - Preview, READY, sin1, tanpa alias, 302 SSO.
  - Log build Vercel: trace turns dan page lengkap. Source = commit.
  - Env live on hanya Preview.
- **Aktif setelah verifikasi:** `access()` dari layout trace halaman = 3 alur, percakapan `46a15798…`, sisa 26 HTTP / 13 generation / USD0.15.

## Trial owner selesai; TA3 ditutup (14 Oktober 2026)
- **Turn trial** (percakapan `46a15798…`, keduanya COMPLETED di primary, tanpa repair/error; Luna requested = resolved, COUNT input = usage):
  - `70fe700f` ta3-p6, "simbol itu maksudnya gmn?" + konfirmasi `lbl-1` (SYMBOL WETH/USDC): 4.4 s, 3256 in / 185 out, USD0.0004181. Observer cache 0 call. Jawaban edukatif tanpa angka/sinyal.
    - Catatan kualitas (bukan blocker, dicatat ke TA5): menyebut WETH/USDC tanpa mengutip ref label; `image.evidence` kosong.
  - `b1e7f346` ta2-p6, "apa maksudnya breakout?": 4.1 s, 1959 in / 252 out, USD0.0003219. Breakout, false breakout, konfirmasi bukan jaminan.
- **Pemakaian trial:** 4 dari 26 HTTP (TEXT#2 2, CONFIRM#3 2, IMAGE#2 0), 2 generation, committed +USD0.00314. Sisa trial tidak dipakai dan tidak dibawa.
- **Penutupan:**
  - Scope `CLOUD-PREVIEW` disabled, env `MENTOR_PREVIEW_LIVE=off` (Preview saja, tidak ada env target lain).
  - `LEDGER_SYNC=export` (+8 baris, 0 dihapus). Lokal = cloud = **400 HTTP / committed USD0.7775737** (measured USD0.5411737). Plafon utama 424 / USD2.50 → sisa 24 HTTP.
- **Owner:** UAT fungsional diterima ("seluruh alur yang saya coba sudah bisa digunakan"). Human acceptance rubrik kualitas 46/24 tetap PENDING.
