## D-80 — tingkat materi opsional (22 Oktober 2026)
Preferences schema1 menambah `learning_level?: beginner|intermediate|expert`; default baru beginner dan revision lama tanpa field dipahami sebagai beginner tanpa dimutasi. Field lain/expected_revision/snapshot preferensi tetap. Pilihan level bukan progress atau sertifikat; tambahan instruksi tetap untrusted data. Response schema tetap3; prompt aktif teks/chart ta2-p10 dan tutor gambar ta3-p15. Catatan versi berikut checkpoint historis.

## Kontrak aktif D-79 — 22 Oktober 2026
`response_schema_version=3`, prompt teks/chart `ta2-p9`, tutor gambar `ta3-p14`; enum draft menambah `HELP_WITH_PENDING`. Catatan versi pada checkpoint TA1/TA3 di bawah bersifat historis. Pergantian topik dan action mode eksplisit mempertahankan kontraknya.

## D-75 — batas tambahan Production owner (20 Oktober 2026)
Izin Production terpisah dari Preview: env/project/origin/DB ref/UUID sesi tepat, consent scope Production dan approval OWNER_PRODUCTION. Flow CHART tetap memakai PLATFORM_DATA historis existing dengan snapshot/evidence yang sama. Harga gambar nyata tetap ditolak untuk konfirmasi; output kualitatif existing tidak dilonggarkan. GET /api/mentor/conversations mengembalikan {conversations:[{id,title,created_at}]} dari 25 row terbaru milik sesi, tanpa data user lain. LiveAccess menambah production? dan expiresAt?, flows boleh CHART; conversationId=null pada Production karena jatah agregat lintas percakapan. RPC mentor_production_state/reserve menegakkan cap/expiry/owner/consent/kill/smoke atomik sebelum HTTP. Kontrak RPC Preview lama tidak berubah. Detail [hasil](reviews/PRODUCTION-MVP-IMPLEMENTATION.md).

# Data contracts
Version 0.1 · Spec implementasi TA1 wajib menerjemahkan ini menjadi runtime schemas tunggal.

## 1. Context reference
Setiap turn mengikat immutable context, preferences_revision dan knowledge_version ketika Send. Model tidak boleh menentukan metadata ownership atau source label.
ContextRef: {context_id, snapshot_id, source_type, symbol, timeframe, captured_at, market_time, timezone, data_status}.
- source_type: TEXT_ONLY / PLATFORM_DATA / UPLOADED_IMAGE.
- TEXT_ONLY: metadata chart null; snapshot_id null.
- PLATFORM_DATA: symbol/timeframe/snapshot_id wajib; data_status HISTORICAL / LIVE / STALE. MVP TA2 hanya HISTORICAL.
- UPLOADED_IMAGE: attachment dan snapshot_id wajib; symbol/timeframe/market_time boleh null; data_status UNKNOWN / HISTORICAL. Waktu upload bukan waktu market.
- captured_at adalah waktu aplikasi menerima/membekukan context. market_time adalah waktu chart; tidak boleh saling menggantikan.
Semua timestamp tersimpan ISO-8601 UTC; timezone display eksplisit dari sumber atau pilihan user.

## 2. Platform snapshot
Snapshot: context reference + provider/feed + exchange bila tersedia + candles + visible_range + visible_indicators + user_annotations.
Candle: {candle_id, time, open, high, low, close, volume: number|null, closed: boolean}.
Validasi urutan time, angka finite, high ≥ max(open,close), low ≤ min(open,close), duplikasi dan batas jumlah.
Snapshot maksimum awal 300 candle dalam range yang terlihat. Jangan kirim seluruh history atau data di luar visible range sebagai seolah terlihat.
Indicator value: {indicator_id, name, value, candle_id, computed_by, parameters}. Tidak boleh mengklaim RSI/ATR tepat jika source/hasil kalkulasi tidak tersedia.
Hitung nilai numerik deterministik di server bila diperlukan dan terdokumentasi; LLM menjelaskan hasilnya. Baseline MVP tidak menghitung indikator baru tanpa kebutuhan fase.

## 3. Image observation
ImageObservation: {snapshot_id, quality, symbol, timeframe, observations[], readable_labels[], uncertainties[], needs_clarification}. GET conversation `images[].observations[].active` (D-68): pembacaan yang dipakai ulang attempt berikutnya (kontrak cache `observationMatches`).
quality: CLEAR / PARTIAL / UNREADABLE / NOT_A_CHART.
observations: {evidence_id, description, region: bounding_box|null}; deskripsi visual, bukan kepastian strategi.
readable_labels: {evidence_id, text, region}; hasil ekstraksi **belum ground truth**.
Nilai exact pada image MVP ditahan dari jawaban sampai user mengonfirmasi label atau adapter data terverifikasi mendukungnya. Sesudah konfirmasi tetap label source “Uploaded image”, bukan live. Angka hipotetis pendidikan diberi label “contoh”, tanpa disamakan dengan chart.
Jika symbol/timeframe user bertentangan dengan label visual: klarifikasi, jangan override diam-diam.
Jika tidak terbaca: null/uncertainty, bukan false atau nol.

## 4. Tutor draft dan envelope
Draft model:
{turn_intent, assessment, sections[], follow_up: string|null, evidence_refs[], annotation_proposals[], uncertainties[]}.
Model **tidak** mengirim `mode`: backend menentukan mode akhir dari action eksplisit + intent yang sudah divalidasi, lalu menaruhnya di `content.mode` envelope (D-25).
- turn_intent: ANSWER_TO_PENDING / HELP_WITH_PENDING / NEW_QUESTION / OUT_OF_SCOPE / NEEDS_CLARIFICATION.
- D-79: HELP_WITH_PENDING hanya untuk ASK saat soal menunggu: tanpa assessment, mode/langkah/binding tetap; follow_up wajib satu pertanyaan dengan tujuan yang sama dan menjadi soal aktif. Guide PARTIAL/INCORRECT tetap di langkah yang sama dengan satu pertanyaan pelengkap; hanya CORRECT maju atau selesai.
- assessment: CORRECT / PARTIAL / INCORRECT / null. Wajib non-null hanya bila turn_intent=ANSWER_TO_PENDING dan ada pending question; selain itu wajib null.
- Kedua field adalah **usulan model**, bukan keputusan. Backend memvalidasi terhadap learning state tersimpan, action eksplisit dan allowlist transition (MENTOR-CONTRACT); kombinasi tidak valid → draft invalid (repair/FAILED), bukan state baru. Backend sendiri yang menulis state dan state_version. (D-19)
Section: {kind, text, context_ids[], evidence_refs[]}.
Allowed kind: SUMMARY / OBSERVATION / INTERPRETATION / SCENARIO / INVALIDATION / LEARNING_NOTE / FEEDBACK.
Annotation proposal: {evidence_ref, label}; server meresolve anchor valid dan memberi nomor. Model tidak menentukan harga atau koordinat overlay langsung.
Envelope server:
{request_id, turn_id, conversation_id, status, contexts[], preferences_revision, knowledge_version, response_schema_version, content, annotations[], state, state_version, error:null|object}.
D-94 menambah `news?` pada envelope server untuk jawaban berita: `{query,candleTime,sources:[{title,url,description,pageDate,beforeCandle}],searchUsd,cached,timeBasis?}`. `pageDate` berasal dari `page_age` indeks (publikasi **atau** perubahan), `beforeCandle` hanya berarti timestamp halaman yang tersedia ≤ candle, bukan bukti publikasi/kejadian. URL hanya dari respons pencarian HTTPS yang tervalidasi. Tidak ada field model untuk sumber. Review 2: `news_request?: {message, fields:{asset?,date?,clock?,zoneMinutes?,badZone?}}` hanya pada turn klarifikasi berita (NEEDS_CONTEXT), dipakai turn berikutnya untuk melanjutkan; section jawaban bersumber mengutip `news:<n>` (urutan `sources`) di `evidence_refs`.
state/state_version adalah hasil transition yang ditulis backend (bukan nilai dari model); pada FAILED keduanya sama dengan sebelum turn.
status: COMPLETED / NEEDS_CONTEXT / OUT_OF_SCOPE / FAILED.
Jika gagal, content=null. UI hanya merender envelope valid. Payload internal seperti model tokens tidak masuk product chat.

Validation: schema, known refs, scope, active/snapshot identity, provenance angka dan validasi annotation. Pemeriksaan semantik memerlukan eval dan review; regex atau schema saja tidak menjamin kebenaran.
TA1 membuat schemas, fixtures dan tests; dokumen ini tidak mengklaim executable schemas telah dibuat.

## 5. API proposal
Path ini contract awal; sesuaikan base path host di TA0 dan dokumentasikan satu kali.
| Endpoint | Input utama | Hasil |
| --- | --- | --- |
| POST /api/mentor/conversations | judul opsional | conversation_id milik session |
| GET /api/mentor/conversations/:id | cursor opsional | pesan tervalidasi dan next_cursor |
| POST /api/mentor/conversations/:id/turns | client_turn_id, expected_state_version, action, message, context refs, preferences_revision (attachment_id ditolak FEATURE_UNAVAILABLE di TA1) | envelope |
| GET /api/mentor/preferences | — | config + revision (0 = default, belum pernah disimpan) |
| PUT /api/mentor/preferences | config + expected_revision | config + revision baru |
| POST /api/mentor/conversations/:id/attachments | body image mentah (D-56/D-57; menggantikan rencana multipart `POST /api/mentor/attachments`) | DRAFT: attachment_id dan metadata preview — lihat §D-57 |
| GET /api/mentor/attachments/:id/content | id | bytes gambar milik session (D-57) |
| DELETE /api/mentor/attachments/:id | id | `{deleted, status: REMOVED\|DELETED}` (D-57) |
| DELETE /api/mentor/conversations/:id | id | deletion conversation + referensi file |
History page 25 pesan, maksimum 100 per read. User ID berasal dari session, tidak dari payload.
Context ref harus dimiliki/diakses session; backend resolve content dari adapter, bukan percaya arbitrary OHLC body client.
Urutan turn (D-25): auth → ownership conversation → resolve client_turn_id existing → (baru) revision terbaru, state_version, quota.
- Turn selesai dengan payload sama → replay envelope tersimpan; tanpa provider call dan tanpa quota.
- client_turn_id sama dengan payload berbeda (action/message/context) → 409 IDEMPOTENCY_CONFLICT.
- Turn FAILED hanya boleh diulang bila error retryable, attempt_count < 2, dan state_version percakapan belum berubah sejak turn dibuat (tidak stale). Retry memakai input terikat (message, preferences_revision, versi) dari turn, bukan payload baru. Jika prompt/knowledge/schema version server sudah berbeda dari versi terikat, retry ditolak sebelum provider dipanggil (409 STATE_CONFLICT, retryable=false, pesan menyebut versi berubah) — tidak memakai versi baru diam-diam (D-27). Identitas provider `{provider, model, reasoning_effort, max_output_tokens, fallback_model}` juga terikat ke turn saat claim pertama (`provider_config`, D-61); retry di provider/model/config lain, atau turn yang di-claim sebelum binding ini (null, mis. era Gemini), ditolak dengan cara yang sama.
- Maksimal satu turn PENDING per conversation (unique partial index), termasuk client_turn_id berbeda → 409 TURN_ACTIVE.
- Setiap attempt punya attempt_token dan lease 45s. Lease kedaluwarsa dipulihkan menjadi FAILED retryable pada claim berikutnya; finish hanya diterima dari pemegang token aktif sehingga worker lama tidak menimpa attempt baru. Tidak ada transaksi DB yang terbuka selama provider call. Ambiguous provider timeout tidak dapat menjamin tidak ditagih dua kali oleh provider; retry terikat aplikasi dan batas attempt.

### TA6 M2 akun (tanpa sesi kecuali password)
| Endpoint | Input | Output |
| --- | --- | --- |
| POST /api/auth/signup | `{email}` | 200 `{ok, message}` generik; 422 `FEATURE_UNAVAILABLE` bila signup tertutup, `INVALID_INPUT` email tak valid; 429 `RATE_LIMITED` |
| POST /api/auth/resend | `{email}` | 200 generik; 422; 429 |
| POST /api/auth/recover | `{email}` | 200 generik; 422; 429 |
| POST /api/auth/password | `{password}` (sesi tautan email ≤ 15 menit) | 200 `{ok}`; 401 tanpa sesi; 403 sesi bukan tautan email; 422 kebijakan |
| GET /auth/callback | `code`, `next` | redirect ke `next` same-origin atau `/login?notice=link` |

## 6. Error contract
400 malformed; 401 unauthenticated; 403 forbidden; 404 missing owned resource; 409 revision/context/state conflict; 413 file too large; 415 unsupported type; 422 invalid input; 429 quota; 502 provider/validation failure; 503 provider not configured; 504 timeout.
Body {code, message, retryable, request_id}; jangan expose secrets/provider raw payload.
| Code | HTTP | retryable |
| --- | --- | --- |
| MALFORMED | 400 | false — body bukan JSON |
| UNAUTHENTICATED | 401 | false |
| FORBIDDEN | 403 | false — origin tidak sama |
| NOT_FOUND | 404 | false — resource tidak ada atau bukan milik session (tidak dibedakan) |
| INVALID_INPUT | 422 | false |
| CONTEXT_UNAVAILABLE | 422 | false |
| CONTEXT_CHANGED | 409 | false — pulihkan snapshot terikat atau keluar panduan; kirim turn baru |
| IMAGE_UNREADABLE | 422 | false (TA3) |
| FILE_TOO_LARGE | 413 | false — gambar >5 MiB (header, stream atau hasil re-encode) (TA3, D-57) |
| UNSUPPORTED_MEDIA | 415 | false — bukan JPEG/PNG/WebP atau Content-Type ≠ magic bytes (TA3, D-57) |
| IMAGE_STORAGE_FULL | 429 | false — batas bytes gambar user/global; hapus gambar lama (TA3, D-57) |
| PREFERENCES_CONFLICT | 409 | true (reload revision) |
| PREFERENCES_UNSUPPORTED | 422 | false — additional_instruction meminta override invariant; message menyebut alasannya (D-20) |
| STATE_CONFLICT | 409 | true untuk state_version usang; false untuk retry stale/tidak eligible |
| TURN_ACTIVE | 409 | true — masih ada turn PENDING di conversation (D-25) |
| IDEMPOTENCY_CONFLICT | 409 | false — client_turn_id dipakai ulang untuk payload lain (D-25) |
| FEATURE_UNAVAILABLE | 422 | false — fitur fase berikut, mis. attachment/compare di TA1 (D-20) |
| OUTPUT_INVALID | 502 | true (turn yang sama, dalam batas attempt) |
| PROVIDER_TIMEOUT | 504 | true (turn yang sama, dalam batas attempt) |
| PROVIDER_UNAVAILABLE | 502 | true untuk kegagalan sementara; false untuk auth/billing/invalid request (detail hanya di log) (D-24) |
| PROVIDER_UNCONFIGURED | 503 | false — key/model server belum dikonfigurasi (D-20) |
| RATE_LIMITED | 429 | true setelah reset quota; TA6 M1: juga batas per jalur (menit/jam) dan slot turn (maks 2 PENDING per user lintas percakapan, 10 per project) — header `Retry-After` (detik) |
| INTERNAL | 500 | false — error tak terduga; detail hanya di log |
Error envelope turn (status FAILED) memakai code yang sama.

## 7. Minimal persistence
Logical entities: preferences(user, revision, config), conversations(owner, state_version, state), turns(conversation, client_turn_id unique, status, context_refs, versions, validated_response), snapshots(owner/source, immutable_payload), attachments(owner, mime, size, storage_key, expiry).
TA0 memakai persistence host jika cocok; jika host tidak tersedia, TA1 memakai Supabase DEV terpisah (lokal) dengan Auth. **Backend-only access (D-25):** tabel dan RPC tidak punya grant untuk anon/authenticated (RLS aktif tanpa policy sebagai lapisan kedua); server memverifikasi session per request lalu memakai service role dengan owner id eksplisit di setiap query/RPC. Preference revisions immutable (insert-only). Tidak menyentuh project Manual Builder atau VSignal existing.
Tidak menyimpan inferred knowledge-gap profile. Reset defaults hanya preferences, tidak menghapus history. Hapus conversation tersedia; reset learning profile baru relevan jika TA6 adaptive memory dibangun.

## D-44 — Runtime TA2 (otoritas implementasi saat ini)
Version 0.2; response_schema_version=2, prompt=ta2-p4 (D-53; ta2-p3 D-51, ta2-p2 D-50, ta2-p1 D-44). Bagian rencana TA1/TA3/TA4 di atas tetap historical/future sesuai fasenya. Schemas tunggal ada di src/mentor/contracts/context.ts dan turn.ts.

- ContextSelector strict: TEXT_ONLY hanya source_type; PLATFORM_DATA hanya source_type/context_id/snapshot_id. contexts maksimum satu. OHLC/source metadata client ditolak; UPLOADED_IMAGE/attachment belum tersedia.
- Snapshot backend: context + fixture_id/hash + provider/exchange + price_basis + volume_unit + cutoff + candles/range + visible_indicators=[] + reviewed educational reference + attribution/review_scope. Baseline WETH/USDC 1h UTC HISTORICAL, execution ratio, volume WETH. Maks 300 candle, IDs unik, finite positive OHLC/high-low valid, ascending numeric UTC/aligned hour, range dan market_time cocok, closed berdasarkan fixed cutoff. Reference price wajib sama dengan anchor open candle.
- POST /api/mentor/snapshots {conversation_id,fixture_id} mengembalikan HistoricalSnapshot lengkap; idempotent untuk satu conversation/fixture/hash. GET /api/mentor/snapshots/:id mengembalikan owned payload. Production menolak fixture; chart provider nyata tetap FEATURE_UNAVAILABLE sebelum claim/quota karena belum ada approval chart.
- mentor_snapshots: immutable JSONB, composite FK conversation/owner; unique id/conversation/owner dan conversation/fixture/hash. mentor_turns.snapshot_id FK composite, ON DELETE CASCADE. Browser tidak mendapat table/function grants; service tidak mendapat UPDATE; trigger juga menolak update oleh DB owner. Capture ulang fixture sama mengembalikan row existing, bukan snapshot baru.
- Evidence: ohlc:<snapshot_id>:<candle_id>:time/open/high/low/close/volume/closed (null volume tidak punya ref); level:<snapshot_id>:reference-08-open. Fact {context_id,snapshot_id,evidence_ref,candle_id,time,field,value,price:null|number}. Envelope schema2 boleh memuat evidence[] yang backend resolve; harga tampil dari facts ini.
- Annotation {number,evidence_ref,label,context_id,snapshot_id,candle_id,time,price}; <=3, ref unik, plain label 1–200 karakter tanpa HTML. Hanya open/high/low/close/level sebagai price anchor; time/volume/closed ditolak. Proposal wajib cite evidence yang digunakan. Model tidak menentukan nomor/time/price/ownership/source label.
- OBSERVATION wajib context_id dan chart ref valid. Unknown/cross-snapshot/ref null ditolak. Pemeriksaan numeric provenance dan relasi close/reference terbatas; SCENARIO/INVALIDATION bersyarat tidak disamakan dengan fakta candle kini. Contoh hipotetis hanya SCENARIO/LEARNING_NOTE terisolasi dengan label 'contoh hipotetis', tanpa context/evidence chart. Validasi ini bukan pengganti eval isi/review.
- Pending/suspended pending optional context_binding {context_id,snapshot_id}. ASK/EXPLAIN_DIRECTLY/RESUME harus binding cocok; EXIT selalu dapat melepas binding. CONTEXT_CHANGED 409 retryable=false, sebelum provider/quota/state. Retry tetap memakai ref lama dan hanya pada versi yang sama; replay envelope lama tetap bisa dibaca. History query contains(context_refs,snapshot_id) atau TEXT_ONLY dilakukan sebelum order/limit8. Annotation bernomor ikut history tepat snapshot; jika nomor belum tersedia model harus clarify.
- GET conversation juga mengembalikan contexts per turn PENDING/FAILED agar refresh/retry mempertahankan selector. Envelope schema1 history masih dibaca; turn gagal pada ta1-p1/p2/p3 tidak boleh retry di ta2-p1/schema2.

## D-57 — TA3 bagian 1: upload, penyimpanan, lifecycle, claim image (aktif)
Detail dan alasan: docs/phases/TA3.md §3–§4 dan §10. Turn runtime tetap §D-44 (prompt ta2-p4).
- **Flag** `MENTOR_IMAGE_ENABLED` (default false): upload dan turn image → FEATURE_UNAVAILABLE. (Sejak D-58 turn image berjalan bila flag aktif; lihat §D-58.)
- **ContextSelector UPLOADED_IMAGE strict:** `{source_type, attachment_id: uuid, user_symbol|null, user_timeframe|null, confirmed: {observation_id, label_ids[1..20]}|null}`; key lain → INVALID_INPUT. `attachment_id` di root body tetap FEATURE_UNAVAILABLE. Request hash image mencakup attachment, klaim dan label terkonfirmasi (unik, terurut); hash TEXT/PLATFORM tidak berubah.
- **Upload** `POST /api/mentor/conversations/:id/attachments`:
  - Origin wajib sama persis dengan `MENTOR_APP_ORIGIN` (403); Content-Type tepat `image/jpeg|png|webp` (415);
  - >5 MiB dari header atau stream terhitung (413);
  - magic bytes = Content-Type (415); sharp decode, satu halaman, ≤4096 px dan ≤16 MP (422);
  - re-encode PNG tanpa metadata, orientasi diterapkan.
  - Respons `{attachment_id, status:"DRAFT", mime, byte_size, width, height, expires_at}`; tanpa provider.
- **Penyimpanan** `mentor_attachments` (bytea, service_role only): satu DRAFT per conversation, draft 24 jam, SENT 30 hari. Batas bytes 100 MiB/user dan 2 GiB global dihitung setelah replacement di bawah lock global; 20 upload/user/hari.
- **Content** `GET /api/mentor/attachments/:id/content`: owner, DRAFT/SENT belum expired; `nosniff`, `private, no-store`, `inline`; lainnya 404.
- **DELETE:** DRAFT dihapus (REMOVED); SENT → DELETED (bytes null, observasi/resolusi dihapus, snapshot dan riwayat tetap); TURN_ACTIVE selama turn PENDING dengan lease hidup.
- **Cleanup** `npm run cleanup:attachments` (`mentor_expire_attachments`, SKIP LOCKED, melewati gambar turn PENDING).
- **Snapshot image:** `snapshot_id = attachment_id`, `context_id = ctx_img_<8 hex>`, `fixture_id = upload:<id>`, `fixture_hash = sha256`, `data_status UNKNOWN`, symbol/timeframe/market_time null, `user_claimed` beku dari Send pertama. Constraint `mentor_snapshots_payload_check` menerima TA2 dan image konsisten saja.
- **Claim** `mentor_claim_turn(..., p_image)`:
  - Send pertama atomik (snapshot + SENT + kuota turns/images) hanya setelah semua cek;
  - follow-up memakai snapshot yang sama;
  - retry: attachment harus SENT/tersedia (CONTEXT_UNAVAILABLE), dan `observer_config` turn harus sama (VERSION_CHANGED → STATE_CONFLICT).
- **Observasi:** `mentor_save_observation` berpagar attempt_token/snapshot/status attachment; identitas unik `(snapshot_id, image_sha256, observer_version, observation_schema_version, provider, model_requested)` (provider sejak D-61; baris lama `legacy` tidak pernah kompatibel); `model_resolved = model_requested`; immutable.

## D-58 — TA3 bagian 2: turn image observer → tutor (aktif di belakang flag)
Detail: docs/phases/TA3.md §4–§5 dan §10.
- **TurnRequest:**
  - action baru `RESOLVE_IMAGE_METADATA`;
  - field `resolution: {observation_id, choices:[{field: symbol|timeframe, choice: LABEL|CLAIM|UNKNOWN}]} | null`, wajib hanya untuk RESOLVE bersama selector image;
  - hash: encoding TEXT/PLATFORM tidak berubah; RESOLVE menambah resolusi kanonik.
- **Pending:** `kind` boleh `METADATA` dengan `origin {action, message}`, `conflicts[{field, claimed, label_id, label_text, observation_id}]` dan `context_binding` wajib. Mode `QUESTION`/`EXPLAIN_CHART` hanya untuk kind ini. Selama pending METADATA hanya RESOLVE atau EXIT_GUIDE yang diterima (INVALID_INPUT).
- **ContextRef** mencakup `ImageContext` (`ctx_img_<8hex>`, UPLOADED_IMAGE, symbol/timeframe/market_time/timezone null, data_status UNKNOWN).
- **Envelope `image`:** `{observation_id, quality, evidence[], resolutions[]}`.
  - Evidence: `{evidence_ref: img:<snapshot>:<observation>:obs-n|lbl-n, kind, text, numeric, confirmed}`. `numeric` hanya dari parse deterministik teks label PRICE_AXIS/PRICE_TAG berstatus VALID (NUMBER_FORMAT_POLICY `price-number-auto-v1`, D-63); SYMBOL/TIMEFRAME/TIME_AXIS/OTHER selalu `numeric: null`. **Label terkonfirmasi (teks mentah) tidak selalu berarti nilai angka resolved:** format AMBIGUOUS/INVALID tetap `numeric: null`.
  - Fakta terkonfirmasi tetap UPLOADED_IMAGE dengan provenance `image_label + user_confirmed`.
- **GET conversation** menambah `images[]` dan `draft` (tanpa bytes).
- **Status deterministik:** quality UNREADABLE/NOT_A_CHART → `NEEDS_CONTEXT` tanpa tutor; konflik metadata → `COMPLETED` dengan pending METADATA, tanpa tutor.
- **Pending METADATA `origin`** = `{action, message, mode, learning_state, pending}`: state belajar sebelum interupsi, dipulihkan oleh RESOLVE (review D-58).
- **Versi:** turn image `prompt_version = ta3-p3` (D-59; ta3-p1/ta3-p2 sebelumnya), `observer_config = {ta3-o1, schema 1, provider, model}`; **kebijakan angka bukti gambar (D-61 audit):** evidence `OBSERVATION` hanya menampilkan deskripsi dengan semua angka diganti `[angka tanpa label]` (numeric null), saat turn dibuat maupun saat dibaca ulang (GET/replay/restore observasi); angka eksak hanya lewat evidence `LABEL` dengan status konfirmasinya; retry dengan versi atau model lain → STATE_CONFLICT non-retryable.
- **Batas:** 1 attempt = 60 s absolut, maks 3 call, 1 repair, lease 75 s; kuota images 10/user/hari (kandidat, `MENTOR_DAILY_IMAGE_LIMIT`).
- **Provider nyata** untuk turn image ditolak (FEATURE_UNAVAILABLE) sampai approval image.
- **Provenance angka (D-59):** angka di SUMMARY/OBSERVATION/INTERPRETATION hanya dari label PRICE_AXIS/PRICE_TAG terkonfirmasi yang di-cite. Symbol/timeframe tidak pernah mengesahkan angka.
- **Live access (D-67):** `GET/POST /api/mentor/live` → `LiveAccess {flows, conversationId, reason, left, consentRequired?, imageSha256s?, trial?}`; `imageSha256s` = hash server gambar yang boleh dianalisis (clear + gambar trial yang diizinkan), `trial` = ketentuan uji owner. Approval `REAL_IMAGE_APP_TRIAL` (`allowed_image_sha256`) hanya untuk permit app.
- **Kebijakan output gambar (D-66, `real-image-qualitative-v2`, prompt ta3-p11; v2 = semua karakter numerik Unicode `\p{N}`, v1 = digit ASCII):** hanya gambar yang hash PNG `processImage`-nya sama dengan clear.png terverifikasi boleh mengonfirmasi PRICE_AXIS/PRICE_TAG. Gambar lain: konfirmasi harga → `INVALID_INPUT` sebelum claim; tidak ada token angka di seluruh prosa (sections, follow_up, uncertainties); SYMBOL/TIMEFRAME tetap dapat dikonfirmasi. GET `images[].price_confirmable` (server, hash hilang → false). `observer_config.image_output_policy` mengikat retry (turn tanpa field → VERSION_CHANGED); replay COMPLETED tidak dihitung ulang.
- **Format angka (D-63, `price-number-auto-v3`, prompt ta3-p8):** satu parser bersama (`readNumber`) untuk nilai label (compile `confirmed_labels.value`, evidence `numeric`) dan token jawaban (validator).
  - Grammar US ketat (`1,234.56`) dan ID ketat (`1.234,56`). Satu tafsiran atau dua tafsiran sama → VALID; dua tafsiran berbeda (`19.098`, `1,234`) → AMBIGUOUS; tidak ada → INVALID (`1.23.4`). Tidak ditebak dari instrument, bahasa UI atau deret sumbu.
  - `confirmed_labels[]` = `{evidence_ref, text, kind, value, value_status: VALID|AMBIGUOUS|INVALID|NOT_PRICE, provenance}`; `value` hanya bila VALID dan kind harga.
  - Token jawaban diambil utuh (`4.150,920` satu token; titik/koma akhir kalimat bukan bagian token) beserta tandanya (`-`, `+`, minus U+2212 dibaca `-`); tanda yang menempel setelah huruf/koma tetap tanda (`Harga-1.1233`); U+2212 selalu tanda; ASCII `-`/`+` setelah digit = rentang (`10-12`); bullet `- ` (berspasi) bukan tanda. +1.1233 tidak pernah mengesahkan -1.1233. Token AMBIGUOUS/INVALID di section bernomor selalu ditolak; angka label belum dikonfirmasi ditolak dalam tafsiran mana pun.
  - TIMEFRAME/SYMBOL angka murni (mis. `15`): teks persis tampil sebagai evidence terkonfirmasi dengan ref penuh, tanpa nilai harga; narasi kualitatif sah, angka `15` di section bernomor tetap ditolak (v2 tidak dilonggarkan).
  - Turn lama tidak ditafsirkan ulang: envelope tersimpan dibaca apa adanya; retry turn ta3-p6/ta3-p7 → STATE_CONFLICT (fencing versi).
- **UI (D-59):** `MentorApp` memakai upload, content, DELETE, `images[]`/`draft`, `resolution` dan `confirmed` di atas. Batas harian `MENTOR_DAILY_UPLOAD_LIMIT` (default 20) dan `MENTOR_DAILY_IMAGE_LIMIT` (default 10).
- **GET conversation `turns[].request`** (review 5160433): `{contexts, resolution} | null`, input asli yang di-hash, disimpan atomik saat claim pertama. Dipakai UI untuk retry dengan input identik; null untuk turn lama.
