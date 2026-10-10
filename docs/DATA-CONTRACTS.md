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
ImageObservation: {snapshot_id, quality, symbol, timeframe, observations[], readable_labels[], uncertainties[], needs_clarification}.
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
- turn_intent: ANSWER_TO_PENDING / NEW_QUESTION / OUT_OF_SCOPE / NEEDS_CLARIFICATION.
- assessment: CORRECT / PARTIAL / INCORRECT / null. Wajib non-null hanya bila turn_intent=ANSWER_TO_PENDING dan ada pending question; selain itu wajib null.
- Kedua field adalah **usulan model**, bukan keputusan. Backend memvalidasi terhadap learning state tersimpan, action eksplisit dan allowlist transition (MENTOR-CONTRACT); kombinasi tidak valid → draft invalid (repair/FAILED), bukan state baru. Backend sendiri yang menulis state dan state_version. (D-19)
Section: {kind, text, context_ids[], evidence_refs[]}.
Allowed kind: SUMMARY / OBSERVATION / INTERPRETATION / SCENARIO / INVALIDATION / LEARNING_NOTE / FEEDBACK.
Annotation proposal: {evidence_ref, label}; server meresolve anchor valid dan memberi nomor. Model tidak menentukan harga atau koordinat overlay langsung.
Envelope server:
{request_id, turn_id, conversation_id, status, contexts[], preferences_revision, knowledge_version, response_schema_version, content, annotations[], state, state_version, error:null|object}.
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
| POST /api/mentor/attachments | multipart image | attachment_id dan preview metadata — **PROPOSED TA3 (D-56): diganti `POST /api/mentor/conversations/:id/attachments` dengan body image mentah; snapshot/claim/klarifikasi image di docs/phases/TA3.md** |
| DELETE /api/mentor/attachments/:id | id | konfirmasi deletion |
| DELETE /api/mentor/conversations/:id | id | deletion conversation + referensi file |
History page 25 pesan, maksimum 100 per read. User ID berasal dari session, tidak dari payload.
Context ref harus dimiliki/diakses session; backend resolve content dari adapter, bukan percaya arbitrary OHLC body client.
Urutan turn (D-25): auth → ownership conversation → resolve client_turn_id existing → (baru) revision terbaru, state_version, quota.
- Turn selesai dengan payload sama → replay envelope tersimpan; tanpa provider call dan tanpa quota.
- client_turn_id sama dengan payload berbeda (action/message/context) → 409 IDEMPOTENCY_CONFLICT.
- Turn FAILED hanya boleh diulang bila error retryable, attempt_count < 2, dan state_version percakapan belum berubah sejak turn dibuat (tidak stale). Retry memakai input terikat (message, preferences_revision, versi) dari turn, bukan payload baru. Jika prompt/knowledge/schema version server sudah berbeda dari versi terikat, retry ditolak sebelum provider dipanggil (409 STATE_CONFLICT, retryable=false, pesan menyebut versi berubah) — tidak memakai versi baru diam-diam (D-27).
- Maksimal satu turn PENDING per conversation (unique partial index), termasuk client_turn_id berbeda → 409 TURN_ACTIVE.
- Setiap attempt punya attempt_token dan lease 45s. Lease kedaluwarsa dipulihkan menjadi FAILED retryable pada claim berikutnya; finish hanya diterima dari pemegang token aktif sehingga worker lama tidak menimpa attempt baru. Tidak ada transaksi DB yang terbuka selama provider call. Ambiguous provider timeout tidak dapat menjamin tidak ditagih dua kali oleh provider; retry terikat aplikasi dan batas attempt.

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
| RATE_LIMITED | 429 | true setelah reset quota |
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
