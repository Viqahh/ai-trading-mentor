# Persiapan trial app owner (D-67) — OFFLINE, 16 Oktober 2026

Tanpa API nyata, deploy, migration cloud, perubahan scope/env/approval aktif, atau aktivasi. Prompt/model/validator/observer tidak diubah. Bukti dan verdict historis tetap. Keputusan: [OWNER-TRIAL-DECISION](OWNER-TRIAL-DECISION.md); langkah: [runbook](../pilot/OWNER-TRIAL-RUNBOOK.md); perencanaan [TA6](../phases/TA6.md).

## Perubahan
| Lapisan | Perubahan |
| --- | --- |
| Approval | `evals/openai-budget.ts`: varian `AppTrialApproval` (`scope: REAL_IMAGE_APP_TRIAL`, data permissions, `allowed_image_sha256`); `loadAppApproval` menerima sintetis atau trial, **menolak approval eval** `REAL_IMAGE_EVAL`; loader eval/sintetis menolak trial. |
| Permit | `local-live.ts`: gambar yang boleh = clear + `allowed_image_sha256` approval (hash server); scope `OWNER-TRIAL` membaca `evals/openai-approval-owner-trial.json`, scope lain tetap approval preview (clear saja, pesan lama). `LiveAccess.imageSha256s` (daftar) + `trial`. Mekanisme budget, consent, kill switch, binding percakapan tidak berubah. |
| UI | `MentorApp`: tawaran kirim mengikuti daftar hash server; ketentuan uji owner (`TRIAL_TERMS`) untuk scope trial; pesan gambar yang tidak diizinkan untuk trial. Ketentuan pilot tidak berubah. |
| Bundling | `next.config.ts`: approval trial ikut trace turns/page/live; `scripts/check-trace.mjs` mewajibkannya bila file ada. Diuji dengan file sementara (tidak di-commit): ketiga trace memuatnya. Pemindaian 16 file trace: tanpa `fixtures/real`, `evals/private`, `.scratch` atau manifest beku. |
| Proposal | `evals/proposals/openai-approval-owner-trial.proposed.json` (NOT_APPROVED): 8 hash dataset, unit `OWNER-TRIAL-TEXT/IMAGE/CONFIRM#1`, kumulatif 694 / USD2.2548981. |

## Bukti alur (provider tiruan)
- **DB pipeline** (`tests/db/preview-pipeline.test.ts`, permit preview asli + OpenAI SDK fetch-mock + budget Postgres; gambar dataset = PNG sintetis sementara): access trial (flows, daftar hash) → pertanyaan bebas pada gambar diizinkan (Sol observer + Luna, aturan kualitatif, prosa tanpa angka) → konfirmasi harga ditolak `INVALID_INPUT` **0 HTTP** → konfirmasi TIMEFRAME (cache observer, evidence numeric null) → follow-up gambar yang sama → gambar lain ditolak `FEATURE_UNAVAILABLE` **0 HTTP** → refresh (`price_confirmable` false) → unit ledger `IMAGE/CONFIRM/IMAGE` dan sisa 112 HTTP / 56 generation → batas scope habis menutup semua flow dengan pesan jatah.
- **E2E** (UI, cookie = jawaban permit): sisa jatah tampil, pertanyaan bebas pada gambar diizinkan, tanpa centang harga + catatan kualitatif, konfirmasi metadata, refresh mempertahankan status, gambar lain tidak ditawarkan (Kirim nonaktif, pesan trial), kartu ketentuan uji owner, pesan batas pemakaian. Login → `?c=` percakapan yang benar dan retry tetap dicakup test yang ada.
- **Unit** (`tests/unit/owner-trial.test.ts`): proposal ditolak semua loader; trial hanya oleh loader app; app tidak menerima approval eval; 8 hash + total proposal; teks ketentuan.
- 8 hash dataset diverifikasi: hash `processImage` = hash file = hash manifest beku (stabil).

## Checks (sekali pada source final)
Lint, typecheck, unit 444, DB 85, build (5 trace), E2E 42.
