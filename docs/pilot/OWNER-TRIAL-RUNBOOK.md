# Runbook — trial app owner dengan gambar dataset yang diizinkan (D-67)

Hanya dijalankan **setelah** keputusan owner atas [paket keputusan](../reviews/OWNER-TRIAL-DECISION.md). Semua langkah cloud/deploy dilakukan oleh agent atau owner sesuai keputusan itu; secret/password hanya lewat Terminal atau dashboard, tidak lewat chat.

## Yang dipakai (sudah ada di kode)
- Permit preview (`src/mentor/core/local-live.ts`): allowlist `MENTOR_PREVIEW_USERS` (user id → scope), consent, scope row DB (`mentor_ai_scopes`), reservasi atomik Postgres (`mentor_ai_reserve`), guard model, kill switch env + DB.
- Scope trial `OWNER-TRIAL` membaca approval sendiri `evals/openai-approval-owner-trial.json` (varian `REAL_IMAGE_APP_TRIAL`, berisi hash server gambar yang diizinkan). Scope lain tetap memakai approval preview lama (clear saja).
- Kebijakan output D-66 `real-image-qualitative-v2` tetap: gambar selain clear → tanpa konfirmasi harga, tanpa angka di prosa; metadata symbol/timeframe bisa dikonfirmasi.

## Langkah aktivasi (urut, berhenti bila satu gagal)
1. **Approval:** salin `evals/proposals/openai-approval-owner-trial.proposed.json` ke `evals/openai-approval-owner-trial.json`, hapus `_status`, isi `approved_by`/`approved_at`/`data_terms_decision` dengan kata-kata keputusan owner, dan baca ulang ledger aktual (lokal = cloud) untuk `max_requests`/`max_cost_usd` (checkpoint + 120 HTTP / USD0.90). Commit; `npm run build` harus menampilkan file itu di trace turns/page/live.
2. **Ledger:** `LEDGER_SYNC=import npm run ledger:sync` lalu ulang (impor ulang 0); totals lokal = cloud.
3. **Scope row (cloud, nonaktif dulu):**
   ```sql
   insert into public.mentor_ai_scopes (prefix, enabled, scope_http, scope_generations, flow_http, max_usd, consented_at)
   values ('OWNER-TRIAL', false, 120, 60, '{"TEXT":40,"IMAGE":48,"CONFIRM":32}', 0.90, null);
   ```
4. **Env Vercel Preview** (Preview saja, bukan Production): `MENTOR_PREVIEW_USERS={"<uuid owner>":"OWNER-TRIAL"}` (mengganti mapping tester lama), `MENTOR_PREVIEW_LIVE=on`, `MENTOR_IMAGE_ENABLED=true`, `MENTOR_PRIMARY_MODEL=gpt-6-luna`, `MENTOR_OBSERVER_MODEL=gpt-6-sol`, `MENTOR_MAX_OUTPUT_TOKENS=2400`, `MENTOR_FALLBACK_ENABLED=false`, `MENTOR_APP_ORIGIN=vercel-deployment`, `MENTOR_PREVIEW_PROJECT_ID=<project>`; `OPENAI_API_KEY` (Preview) sudah ada — tidak dicetak. UUID owner dibaca dari Supabase Auth (service role, tanpa mencetak key).
5. **Deploy Preview** dari commit yang sama (`vercel deploy`, tanpa `--prod`, tanpa alias Production); verifikasi build log: trace turns/page/live memuat approval trial; tanpa `fixtures/real`/`evals/private` (`.vercelignore`).
6. **Aktifkan:** `update public.mentor_ai_scopes set enabled = true where prefix = 'OWNER-TRIAL';` Owner login, menyetujui ketentuan uji di app (consent tercatat di scope).
7. **Pakai:** upload salah satu `fixtures/real/R01.png` … `R08.png` dari Mac owner (PNG final; hash server = hash di approval) atau `clear.png`; pertanyaan bebas, konfirmasi symbol/timeframe, follow-up, refresh. Gambar lain ditolak sebelum HTTP.

## Pemantauan dan stop
- Sisa jatah tampil di kartu "Status uji AI nyata". Ledger cloud → lokal: `LEDGER_SYNC=export npm run ledger:sync` (lalu `import` untuk memastikan cocok).
- **Stop segera:** `MENTOR_PREVIEW_LIVE=off` (env, redeploy) atau `update public.mentor_ai_scopes set enabled = false where prefix = 'OWNER-TRIAL';` (DB, langsung). Tidak ada fallback ke provider tiruan.
- Penutupan: scope disabled, env off, ledger direkonsiliasi, hapus mapping owner dari `MENTOR_PREVIEW_USERS`.

## Data
Upload trial disimpan di Supabase Preview `nsjyakdlrlmhcoliqddo`: `public.mentor_attachments` (bytes PNG hasil proses), `mentor_image_observations`, `mentor_turns`/pesan. Draft dihapus otomatis 24 jam, gambar terkirim 30 hari (pg_cron `mentor_expire_attachments`); percakapan sampai dihapus. Retensi OpenAI mengikuti ketentuannya (store=false bukan zero retention). Gambar tidak masuk Git atau bundle Vercel.
