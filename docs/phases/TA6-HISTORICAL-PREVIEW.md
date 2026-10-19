# Chart historis di Preview privat

19 Oktober 2026 · instruksi owner: lanjutkan chart historis Preview setelah M3 CLOSED.

## Cakupan

Menampilkan snapshot fixture historis yang sama pada akun owner di Preview privat. Bukan feed live, sumber baru, integrasi TA4, evaluasi kualitas chart, atau izin mengirim chart ke model. M3 tetap CLOSED; ini pekerjaan terpisah.

Metadata historis, attribution, fingerprint, candle, reference pendidikan dan `review_scope: LOCAL_DEVELOPMENT_ONLY` tetap utuh. Nilai review scope mencatat asal review fixture; izin display Preview diputuskan terpisah di server berdasarkan instruksi owner ini. Tidak mengarang review manusia/pilot atau meningkatkan status review data.

## Izin server

- Development/test lokal tetap berjalan.
- Hosted harus `VERCEL_ENV=preview`, `MENTOR_HISTORICAL_PREVIEW_ENABLED=true`, dan `VERCEL_PROJECT_ID` harus sama dengan `MENTOR_PREVIEW_PROJECT_ID` yang sudah dipakai pengaman Preview.
- `MENTOR_HISTORICAL_PREVIEW_USERS` berisi UUID akun yang diizinkan, dipisahkan koma. Kosong atau satu entri tidak valid menolak seluruh daftar. Identitas berasal dari sesi terverifikasi, bukan body request.
- Factory, create snapshot dan read snapshot memakai keputusan yang sama. Akun yang tidak diizinkan ditolak sebelum akses database.
- Ownership percakapan/snapshot, katalog fixture, schema dan fingerprint tetap divalidasi.
- Production tetap ditolak meski flag dan daftar UUID terpasang.
- Server mengirim kemampuan display ke UI. Tombol muat chart tidak ditawarkan bila tidak tersedia.
- Izin display tidak memerlukan key AI, consent/scope AI, atau flag live. Larangan model nyata untuk chart historis tetap di jalur turn sebelum claim, quota dan provider.

## Verifikasi offline

- Lint dan typecheck: PASS.
- Unit: 487/487 PASS (473 baseline + 14 izin/ownership/no-AI).
- UI komponen nyata dengan API simulasi: 13/13 PASS (12 baseline + 1 kontrol chart yang tidak tersedia).
- Regression pada source 92a4b55: 4 unit gagal pada penolakan/akses Preview yang lama; regression UI gagal karena tombol chart masih muncul ketika kemampuan display false. Source baru dipulihkan setelah reproduksi.
- DB Supabase dan baseline E2E full-stack: NOT_RUN di runtime Codex ini (tidak ada Docker/Supabase lokal atau akun dev lokal). Unit ownership menggunakan klien Supabase dengan HTTP mock; tidak diklaim sebagai hasil DB/cloud.
- Build production lokal: PASS; kelima trace wajib PASS; audit bundle 568 file bersih (credential pengganti khusus build, bukan secret cloud). Rilis hosted dicatat terpisah setelah dijalankan.

Tidak ada dependency aplikasi baru, migration, perubahan Auth, model, prompt, guard AI, approval, budget atau ledger.

## Rilis Preview privat

Target: Vercel `ai-trading-mentor-preview` (`prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4`), Supabase `nsjyakdlrlmhcoliqddo`, Preview terproteksi SSO. Dua env baru hanya pada Preview: flag display dan daftar UUID owner. Jangan mengubah env AI/live, signup atau Production.

Smoke dengan sesi owner: muat chart → lihat historical/source/snapshot → ringkas/buka → Detail → Workspace/Hub → reload → chart + keyboard Safari. Tidak mengirim pertanyaan chart ke AI. Read-only/muat fixture tidak memanggil provider atau menambah ledger AI.

Rollback: matikan `MENTOR_HISTORICAL_PREVIEW_ENABLED` pada Preview lalu redeploy, atau kembali ke deployment M3 source e988ed7. Snapshot yang telah dibuat tidak perlu dihapus; izin read/create selanjutnya kembali tertutup. Tidak ada rollback DB/Auth.

## Hasil rilis dan handoff

- Source implementasi: `8ac2203a574e80a31ad2dbf43d027b5a0dfb7a07`, branch `codex/private-preview-historical-chart`, draft PR https://github.com/Viqahh/ai-trading-mentor/pull/1. Default branch tidak diubah.
- Build bersih dengan NODE_ENV production dan konfigurasi Preview simulasi: PASS; `/` dan `/learn` dinamis, trace wajib PASS, audit 569 file bersih. Tidak menggunakan secret cloud untuk build lokal.
- Target cloud dibaca: project/team dan Supabase sesuai target M3, SSO tetap aktif, deployment aktif tetap `dpl_65hYNyhrdoC1HJGdYnNnazMxyuu9` (e988ed7).
- Dua env display dibuat hanya untuk Preview pada branch baru. Daftar akun hanya owner yang sudah tercatat pada `MENTOR_PREVIEW_OWNER_ID`; UUID tidak disalin ke source. Flag display dikembalikan ke **false** setelah deploy tertahan. Env AI/live/Production, Auth dan DB tidak diubah.
- Tidak ada deployment baru: target literal `preview` ditolak validasi API; percobaan tanpa target ditolak pemeriksaan persetujuan otomatis karena berisiko memilih Production/environment lain; percobaan target eksplisit `staging` juga ditolak otomatis (alasan yang diterima terpotong setelah `target:`). Tidak melanjutkan lewat jalur lain.
- Hosted smoke chart dan keyboard Safari dengan chart: **NOT_RUN**. Cloud ledger tidak dibaca ulang di runtime ini; tidak mengklaim rekonsiliasi checkpoint baru. Tidak ada call model, perubahan AI approval/budget/ledger atau pengiriman email.
- Rilis Preview memerlukan penyelesaian penolakan persetujuan otomatis dan verifikasi target yang eksplisit; baru sesudahnya nyalakan flag display branch dan deploy source ini. Jangan mengganti environment atau membuka Production untuk meloloskan rilis.
