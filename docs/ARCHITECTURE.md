# Architecture
Version 0.1 · Satu backend modular; hindari microservices dan agent framework sebelum diperlukan.

## Stack dan boundary
Jika repo host sesuai: reuse framework, auth, UI dan DB host.
Jika belum ada source host: local prototype Next.js + TypeScript, runtime schema validator, server routes, Gemini adapter; persistence DEV Supabase terpisah. Versi package dipilih dari repo dan official docs ketika implementasi, bukan ditebak dari plan.
Mentor core tidak bergantung brand, chart renderer, Gemini SDK, atau struktur VSignal.

Module boundaries:
- mentor/ui: panel, messages, rules, composer.
- mentor/core: modes, state transitions, preferences compiler.
- mentor/contracts: runtime schemas dan types yang diturunkan.
- mentor/context: ContextAdapter, snapshot ownership dan provenance.
- mentor/knowledge: approved content dan retrieval.
- mentor/providers: MentorProvider; GeminiProvider pertama.
- mentor/validation: draft/evidence/output checks.
- mentor/storage: session-scoped persistence.
Jangan membuat class/service per fungsi kecil. Satu interface provider, satu context adapter dan fungsi pure untuk state sudah cukup.

## Pipeline
1. Authenticate per request, validate ownership, resolve client_turn_id existing (replay/retry), lalu untuk turn baru cek revision/state/quota dan claim atomik. Maksimal satu turn aktif per conversation; attempt_token + lease mencegah worker lama menimpa attempt baru. Tabel/RPC hanya bisa diakses server (D-25).
2. Resolve mode dari action eksplisit atau learning state conversation. Untuk pesan bebas, tutor draft yang sama mengusulkan `turn_intent`/`assessment` (D-19); backend memvalidasi terhadap allowlist/state dan menulis transition. Classifier terpisah hanya bila terbukti perlu dan masih dalam budget.
3. Freeze contexts, preferences revision dan approved knowledge version.
4. Select relevant approved lessons. Text-only tidak memerlukan market data.
5. PLATFORM_DATA: backend normalisasi snapshot, tutor menerima bukti terstruktur.
6. UPLOADED_IMAGE: observer mengekstrak data visual tidak tepercaya; tutor menerima observation tervalidasi dan batas uncertainty.
7. Compile product policy + mode contract + preferences + relevant content. User text dipisahkan dari instruction.
8. Generate structured draft; validate schema, refs, context, numerics dan behavior.
9. Persist validated response dan state transition; render.
Tidak menjalankan tools untuk broker, web search, arbitrary URL atau code execution.

## Model/API decision
**Berlaku sejak D-61 (12 Oktober 2026):** satu jalur produksi OpenAI Responses API, model `gpt-6-luna` untuk text, chart historis, observer dan tutor gambar; `store:false`, gambar inline `input_image` (data URL), `text.format` JSON Schema strict, `reasoning.effort: low` eksplisit, SDK `maxRetries: 0`. Server: `OPENAI_API_KEY` (server-only), `MENTOR_PRIMARY_MODEL` (default gpt-6-luna), `MENTOR_MAX_OUTPUT_TOKENS` (default 2.400; observer 1.500). Nama model Gemini ditolak (PROVIDER_UNCONFIGURED). Adapter Gemini hanya tersisa untuk harness diagnosis arsip yang PAUSED. Paragraf Gemini di bawah adalah catatan historis.
Official models directory yang dibuka 3 Oktober 2026 mencantumkan stable **gemini-3.8-flash**. Jadikan kandidat pertama text dan vision; belum merupakan hasil benchmark project.
Konfigurasi server: GEMINI_API_KEY, MENTOR_PRIMARY_MODEL, MENTOR_FALLBACK_MODEL, MENTOR_FALLBACK_ENABLED (default false), MENTOR_MAX_OUTPUT_TOKENS (default 1.200; kandidat eval 2.400, D-36). MENTOR_API_MODE tidak diimplementasikan: hanya Interactions (D-26). Jangan memakai alias latest atau menanam model ID dalam banyak file.
Interactions API tercantum di dokumentasi resmi; TA0 memeriksa versi SDK, fitur schema/image, retention dan hasil smoke test sebelum memilih endpoint. Tidak mengandalkan klaim tanggal GA dalam diskusi sebelumnya.
GeminiProvider mengembalikan draft domain; vendor response tidak bocor ke UI. Jangan implementasi provider kedua dulu. Config model yang tak tersedia menghasilkan error jelas, bukan silent substitution.

### Model fallback (D-24)
Satu GeminiProvider dengan primary_model dan fallback_model configurable. Fallback eksplisit, terlog, dan disabled sampai model cadangan lolos capability check (Interactions, JSON Schema yang sama, store=false) dan eval slice critical; nama model belum dikunci.
- Hanya untuk kegagalan sementara yang eligible: 5xx/unavailable, rate/kapasitas sementara, network error, timeout per-call dengan sisa deadline cukup. Tidak untuk policy/safety block, auth, quota/billing, request invalid, model 404, output invalid (itu jalur repair) atau error tak dikenal (fail-closed).
- Maksimal satu fallback. Fallback, repair dan retry SDK berbagi batas call, deadline dan token budget di bawah; retry internal SDK dimatikan agar tidak ada percobaan tersembunyi.
- Input beku yang sama: contexts/snapshot, preferences_revision, knowledge/prompt version, JSON Schema dan validator. Hanya model yang berbeda.
- Log: model_requested, model_used, fallback_reason, call_count, latency dan tokens per call.

Structured JSON memastikan bentuk output, bukan kebenaran fakta. Image understanding tetap dapat salah membaca detail. Aplikasi dan evaluator harus memeriksa bukti.
Sumber: [models](https://ai.google.dev/gemini-api/docs/models), [structured output](https://ai.google.dev/gemini-api/docs/structured-output), [image understanding](https://ai.google.dev/gemini-api/docs/image-understanding), [Interactions](https://ai.google.dev/gemini-api/docs/interactions-overview).

## Knowledge tanpa overengineering
TA1: 20 materi pendek masih draft (belum approved); retrieval deterministik top 3 hanya menerima approved docs. Saat ini jawaban umum memakai evidence_refs kosong dan label bukan materi terkurasi (status TA1/D-36). Ini retrieval baseline, belum vector RAG.
TA2–TA3 tetap baseline ini selama memadai. Tambah embedding/vector hanya jika benchmark menunjukkan retrieval gagal. Cosine similarity bukan ukuran kebenaran artikel.
Endpoint embedding diverifikasi saat fase tersebut; diskusi sebelumnya menyebut gemini-embedding-2, sedangkan models directory saat pengecekan mencantumkan gemini-embedding-2-preview. Jangan menyalin nama lama tanpa verifikasi.
Materi generated belum approved; non-approved content tidak dipakai untuk klaim kurikulum terkurasi.

## Budget dan latency
- Text/platform baseline: 1 tutor call; maksimal 1 tambahan classifier, repair **atau fallback**, total ≤2.
- Image baseline: 1 observer + 1 tutor; maksimal 1 classifier, repair **atau fallback** tambahan, total ≤3.
- Retry SDK = 0; satu call = satu HTTP request. Retry user pada turn sama adalah attempt baru yang terlihat dengan batas sama (attempt_count ≤2).
- Error berulang: hentikan; tampilkan error terkontrol. Tidak ada loop agent/retry tanpa batas.
- Input text ≤4.000 karakter; context history ≤8 turn terakhir + pending learning state; ringkasan lama opsional setelah ada kebutuhan.
- Knowledge maksimal 3.000 token. Total provider input text target ≤10.000 token, image ≤14.000 text-equivalent di luar perhitungan image vendor. Ukur biaya image nyata.
- Output provider text: MENTOR_MAX_OUTPUT_TOKENS, default 1.200 termasuk thinking; kandidat eval 2.400 + thinking low belum diverifikasi pada ta1-p3 (D-36). Image masih rencana TA3: observer 1.500/tutor 1.200; jangan menyebutnya hasil ukur.
- Deadline keseluruhan 30s text/60s image termasuk extra call; gunakan AbortSignal/deadline remaining. Text: primary timeout 20s, call kedua hanya bila sisa ≥8s (D-25).
- Catat actual tokens/calls/latency; jangan menyebut free tier cukup atau quote harga tanpa account/pricing check.
- Pilot dev default 30 turn per user per hari, maksimal 10 image; configurable dan atomic. TA0 menetapkan hard project spend budget bersama owner sebelum paid usage.

## Chart lifecycle
PLATFORM snapshot melekat ke turn. Tab switch memperbarui active context untuk send berikutnya. In-flight response tetap context lama; ditampilkan sebagai pesan lama, overlay-nya tidak muncul pada chart baru.
Pinned chart hanya reference comparison. Guide dibekukan pada snapshot pertanyaan; perubahan data/tab meminta restart atau kembali ke snapshot tersebut.
Compare menerima tepat 2 snapshot eksplisit; response dipisah per context dan kesimpulan pembanding tidak menganggap timeframe sama. Hanya TA4.

## D-44 — TA2 implementation boundary
Satu context module memakai fixture server reviewed, evidence resolver pure dan immutable snapshot DB. Routes snapshots menggunakan handler auth/session/JSON same-origin yang sudah ada; tidak ada browser OHLC atau mock Auth route. Service melakukan ownership → existing/replay → owned snapshot/binding/provider-approval guard → claim atomik → frozen prompt → shared validator → finish. RPC memeriksa binding lagi setelah lock conversation sebelum quota. Tidak menahan transaksi selama provider.
History disaring source/snapshot sebelum limit dan memuat validated numbered annotations. UI memuat snapshot API yang sama dengan tutor, menyimpan selector saat Send/retry, refresh memulihkan snapshot existing; metadata pesan tidak direlabel dari current chart. EXIT tanpa context, RESUME memulihkan chart terikat. Renderer lifecycle remove/unsubscribe; annotations kosong menggunakan constant stabil.
Production fixture blocked; provider nyata untuk chart blocked sampai approval terpisah. Gemini adapter/default config/cap/fallback/ledger tidak diubah. UI harness Vite+Playwright menjalankan komponen actual dengan endpoint dimock, bukan bukti Next/Auth/Supabase integration. Lihat TA2-UAT/STATUS untuk bukti dan gate OPEN.
