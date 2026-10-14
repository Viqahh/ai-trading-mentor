# TA3 — Uploaded chart + two-stage analysis
Updated: 14 Oktober 2026 · **TA3 DITUTUP (engineering + Preview privat OpenAI): smoke cloud 3 alur lolos (CONFIRM via retest ta3-p6), trial owner selesai, UAT fungsional owner DITERIMA 14 Okt. Human acceptance rubrik kualitas 46/24 tetap PENDING.** Ledger 400 / USD0.7775737; live mati. Checklist §10, penutupan §7. Lanjutan: [TA5 PROPOSED](TA5.md). — Riwayat: 11 Oktober 2026 · D-56–D-60 · **Fondasi, backend observer→tutor, UI upload dan runner eval offline DIIMPLEMENTASIKAN dengan provider tiruan. Fixture REVIEWED oleh owner; dua smoke nyata ditolak HTTP 400 sebelum output observer. Engineering TA3 OPEN; kualitas AI belum PASS.** Checklist §10.
Otoritas: PRD FR-09/FR-13; DATA-CONTRACTS §1/§3/§5/§6; SECURITY-AND-OPERATIONS (Upload, Retention); ARCHITECTURE (image baseline); ROADMAP TA3.
Turn text/TA2 tetap prompt **ta2-p4** (schema 2; DATA-CONTRACTS §D-44). Turn image mencatat tutor **ta3-p3** (ta3-p1/ta3-p2 sebelumnya, tidak pernah dijalankan pada model nyata) dan observer **ta3-o1** (D-58). Bagian aktif ditandai di §10 dan DATA-CONTRACTS §D-57/§D-58.

## 1. Goal, scope, pengecualian
User belajar dari screenshot chart sendiri tanpa mentor mengarang angka:
- **Satu gambar per turn.** Alur: pilih atau drag-drop → preview (thumbnail, ukuran, dimensi) → Remove → Send.
- **Tidak ada analisis provider sebelum Send.** Upload hanya validasi dan simpan draft.
- **Dua tahap.** Observer mengekstrak observasi visual terstruktur → backend memvalidasi → tutor menjelaskan memakai observasi tervalidasi. Output observer **tidak** ditampilkan sebagai jawaban; UI hanya menampilkan envelope tutor dan, untuk konfirmasi, label terbaca bertanda "belum dikonfirmasi".
- **Penanganan:** gambar jelas, buram, terpotong, bukan chart, metadata user bertentangan dengan label, observer meminta klarifikasi, dan teks injeksi di dalam gambar.
- **Sumber jujur.**
  - Uploaded image bukan data live.
  - `context.symbol/timeframe/market_time` tetap `null`.
  - Waktu upload (`captured_at`) bukan waktu market.
  - Angka hasil pembacaan gambar bukan ground truth dan baru boleh dipakai tutor setelah user mengonfirmasi label tertentu (§4.5).
  - Konfirmasi atau resolusi user **tidak** mengubah sumber menjadi PLATFORM_DATA; provenance tetap "Uploaded image · dikonfirmasi user".

Tidak termasuk:
- multi-gambar, URL remote, PDF/SVG/GIF/HEIC;
- overlay anotasi di atas gambar;
- OCR server-side, classifier tambahan, fallback model;
- chart live/feed, pin/compare (TA4);
- live eval image tanpa approval tersendiri (§7).

## 2. Konflik runtime yang diselesaikan sebelum coding
| Konflik | Kondisi sekarang | Keputusan TA3 (PROPOSED) |
| --- | --- | --- |
| Handler JSON-only | `route()` mewajibkan `application/json` untuk POST/PUT; origin dicek hanya bila header ada | Opsi per-route `accept: "image"` hanya untuk route upload (§3.2). Route lain tetap JSON-only dan tidak berubah. |
| Claim hanya PLATFORM_DATA | `mentor_claim_turn` me-resolve/memvalidasi snapshot hanya bila `source_type = 'PLATFORM_DATA'` (turn baru dan retry) | RPC diperluas untuk UPLOADED_IMAGE (§3.4): ownership, conversation, attachment status/expiry, snapshot, binding, idempotency, kuota image, dan pembuatan snapshot atomik pada Send pertama. |
| Lease 45 s vs deadline image 60 s | `LEASE_SECONDS=45`, deadline text 30 s | Turn image memakai lease **75 s** lewat parameter `p_lease_seconds` yang sudah ada. Fencing attempt_token, satu PENDING per conversation, dan recovery lease tidak berubah. Polling UI image 40 × 2 s. |
| Selector image `loose` | `{source_type:"UPLOADED_IMAGE"}` lalu FEATURE_UNAVAILABLE | Selector strict §4.1; validator img §4.4. |
| Binding/history/retry | `context_binding {context_id, snapshot_id}`; history difilter snapshot_id | Gambar diwakili snapshot di `mentor_snapshots` (§3.3), sehingga binding, CONTEXT_CHANGED, filter history dan retry TA2 dipakai ulang. `contexts` tetap maks 1, jadi screenshot dan OHLC historis tidak tercampur. |
| Retry mengulang observer | — | Observasi immutable dengan identitas dan syarat kompatibel §4.3; disimpan lewat RPC berpagar (§3.5). |

## 3. Storage, upload, lifecycle
### 3.1 Penyimpanan (private, tanpa Supabase Storage)
Supabase Storage lokal dimatikan (`supabase/config.toml [storage] enabled=false`); mengaktifkannya butuh restart stack. Bytes hasil re-encode disimpan di Postgres (`bytea`) dan hanya dibaca lewat route ber-session.
- ponytail: bytea untuk prototype. Batas di bawah mencegah pertumbuhan tanpa batas; pindah ke private bucket bila batas global tercapai secara rutin.
- Tabel `mentor_attachments`:
  - Kolom: `id uuid pk` (server), `owner_id`, `conversation_id` (FK komposit, ON DELETE CASCADE), `status` DRAFT/SENT/EXPIRED/DELETED, `mime`, `bytes bytea null`, `byte_size`, `width`, `height`, `sha256`, `created_at`, `expires_at`, `sent_at null`.
  - Check: bytes null ⇔ status ∈ {EXPIRED, DELETED}; dimensi ≤4096; width×height ≤16.777.216; byte_size ≤5.242.880.
  - Partial unique index `(conversation_id) where status = 'DRAFT'`: maks satu draft per conversation.
- **Batas retained bytes** (bytes non-null, DRAFT+SENT), dicek atomik saat upload (§3.2):
  - per user **≤ 100 MiB** (sekitar 20 gambar 5 MiB; pemakaian nyata lebih kecil setelah re-encode);
  - global prototype **≤ 2 GiB**.
  - Melebihi → `IMAGE_STORAGE_FULL` 429, non-retryable, dengan pesan untuk menghapus gambar lama.
  - Batas lain tetap: 20 upload/user/hari dan 10 image turn/user/hari (kandidat).
- Hak akses:
  - RLS aktif tanpa policy; anon/authenticated tanpa grant.
  - Mutasi hanya lewat RPC service_role (§3.2–§3.6).
  - Query daftar/riwayat tidak pernah memilih `bytes`.
- Nama file user tidak disimpan; semua ID/nama internal dibuat server.

### 3.2 Upload: protokol dan perlindungan
`POST /api/mentor/conversations/:id/attachments`:
- **Body:** bytes gambar mentah; Content-Type tepat `image/jpeg`, `image/png` atau `image/webp`.
- **CSRF:**
  - Content-Type ini bukan CORS-safelisted, sehingga form lintas situs tidak dapat mengirimnya dan `fetch` lintas situs memicu preflight yang tidak dijawab.
  - Route ini **mewajibkan** header `Origin` yang sama persis dengan origin aplikasi yang dikonfigurasi server (`MENTOR_APP_ORIGIN`, mis. `http://127.0.0.1:3000`). Tanpa Origin, berbeda, atau env belum dikonfigurasi → 403.
  - Route lain tidak berubah.
- **Auth:** `sessionUserId()` per request, lalu ownership conversation (404 bila bukan milik session).
- **Ukuran:**
  - `Content-Length`, bila ada, hanya precheck: >5 MiB → 413 tanpa membaca body.
  - Body **selalu** dibaca sebagai stream dengan penghitung byte. Pembacaan dihentikan dan dibatalkan begitu melewati 5.242.880 byte → 413.
  - Body dibaca sebelum await lain (pelajaran D-34).
- **Validasi**, mime browser tidak dipercaya:
  1. Magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF....WEBP`) harus cocok dengan Content-Type, bila tidak → 415.
  2. `sharp` decode (`limitInputPixels: 16_777_216`, `failOn: "error"`). Lebih dari satu halaman atau animasi, dimensi di luar batas, atau bytes rusak → IMAGE_UNREADABLE 422.
  3. Re-encode `.rotate()` lalu PNG (kandidat; ukur), tanpa metadata. Hasil >5 MiB → 413.
- **Penyimpanan** lewat RPC `mentor_put_draft(owner, conversation, data, mime, width, height, caps…)` dalam satu transaksi:
  - lock conversation `FOR UPDATE` (urutan lock sama dengan claim);
  - lalu **satu advisory lock global** `pg_advisory_xact_lock(hashtext('mentor_image_bytes'))`. Lock per owner tidak cukup: dua user berbeda bisa lolos cek global bersamaan. Lock global menyerialkan cek dan penambahan bytes semua upload; urutan selalu conversation → lock global, dan tidak ada jalur lain yang mengambil lock global (DELETE/cleanup hanya mengurangi bytes). ponytail: satu lock global untuk prototype; counter per shard bila throughput upload penting;
  - total user dan global dihitung **setelah replacement**: bytes DRAFT lama conversation itu tidak dihitung;
  - cek batas user, global dan upload harian (`mentor_usage_daily.uploads`); semua cek sebelum tulis;
  - `byte_size` dan `sha256` dihitung di SQL dari bytes, bukan dari client;
  - hapus DRAFT lama conversation itu (replacement), lalu insert DRAFT baru `expires_at = now()+24 jam`.
- **Respons:** `{attachment_id, status:"DRAFT", mime, byte_size, width, height, expires_at}`. Tanpa provider call.
- **Dependency:** `sharp@0.35.5` sudah terpasang lewat Next 16.3.8; dijadikan dependency langsung versi sama saat implementasi. Decode hanya di server.

### 3.3 Snapshot image immutable dan constraint
- **Identitas:** satu snapshot per attachment, dengan **`snapshot_id = attachment_id`**, sehingga id diketahui sebelum Send dan dipakai untuk binding.
- **`context_id`:** `ctx_img_<8 hex pertama snapshot_id>`.
- Kolom `fixture_id`/`fixture_hash` (NOT NULL di TA2) diisi:
  - `fixture_id = 'upload:<attachment_id>'`
  - `fixture_hash = sha256` (bytes re-encode)
  - Unique `(conversation_id, fixture_id, fixture_hash)` tetap.
- Payload image (dibangun di SQL dari row attachment, bukan dari body client):
```json
{
  "context": {
    "context_id": "ctx_img_1a2b3c4d", "snapshot_id": "<attachment_id>", "source_type": "UPLOADED_IMAGE",
    "symbol": null, "timeframe": null, "captured_at": "<UTC saat claim Send pertama>", "market_time": null,
    "timezone": null, "data_status": "UNKNOWN"
  },
  "fixture_id": "upload:<attachment_id>", "fixture_hash": "<sha256>",
  "attachment_id": "<attachment_id>", "mime": "image/png", "width": 1440, "height": 900,
  "user_claimed": { "symbol": "BTCUSDT", "timeframe": null }
}
```
- **Constraint baru** (menggantikan check TA2 lewat migration additive: drop lalu add constraint bernama, tanpa mengubah data):
```sql
check (coalesce(
  payload->'context'->>'snapshot_id' = id::text and payload->'context'->>'context_id' = context_id
  and payload->>'fixture_id' = fixture_id and payload->>'fixture_hash' = fixture_hash
  and (
    (payload->'context'->>'source_type' = 'PLATFORM_DATA' and payload->'context'->>'data_status' = 'HISTORICAL')
    or (payload->'context'->>'source_type' = 'UPLOADED_IMAGE' and payload->'context'->>'data_status' = 'UNKNOWN'
        and fixture_id = 'upload:' || id::text and payload->>'attachment_id' = id::text
        and payload->'context'->>'symbol' is null and payload->'context'->>'timeframe' is null
        and payload->'context'->>'market_time' is null)
  ), false))
```
- **Kepemilikan dan immutabilitas:**
  - Tidak ada FK snapshot → attachment, karena snapshot TA2 tidak punya attachment, dan snapshot image harus tetap ada setelah bytes gambar dihapus/expired.
  - Keterikatan dijamin constraint di atas (`id = attachment_id`, `fixture_id = 'upload:'||id`) dan RPC claim, yang memeriksa owner/conversation attachment sebelum insert.
  - FK conversation/owner TA2 dan cascade delete conversation tetap. Trigger no-update dan grants tetap.
- **Klaim user:** `user_claimed` dibekukan dari selector Send pertama. Klaim yang berbeda pada turn berikutnya diabaikan. Koreksi metadata memakai alur resolusi §4.6, bukan upload ulang.

### 3.4 Claim RPC: turn baru, retry, Send pertama (atomik)
`mentor_claim_turn` mendapat parameter tambahan `p_image jsonb default null` (null untuk TEXT/PLATFORM): `{attachment_id, user_claimed, observer, daily_image_limit}`. Service mengirim `p_context_refs` image sebagai selector minimal `[{source_type:"UPLOADED_IMAGE", snapshot_id, context_id}]`; RPC menggantinya dengan `payload->'context'` snapshot sebelum menyimpan turn.

Satu transaksi, urutan lock tetap (conversation → turn → attachment → snapshot):
1. Lock conversation `FOR UPDATE`, lalu recovery lease kedaluwarsa (perilaku lama).
2. **Turn existing** (client_turn_id sama):
   - IDEMPOTENCY_CONFLICT / REPLAY / TURN_ACTIVE / NOT_RETRYABLE / STALE / VERSION_CHANGED seperti sekarang, **sebelum** sentuhan attachment apa pun. Replay tidak mengubah attachment, snapshot atau kuota.
   - VERSION_CHANGED juga mencakup **konfigurasi observer yang terikat turn** (`mentor_turns.observer_config` = `{observer_version, observation_schema_version, model_requested}` dari `p_image.observer` saat turn dibuat). Retry dengan konfigurasi lain → `VERSION_CHANGED` → STATE_CONFLICT 409 non-retryable, sebelum provider (§5.3).
   - Retry image: lock attachment `FOR UPDATE`; harus SENT, bytes non-null, `expires_at > now()`, owner/conversation sama → kalau tidak, `CONTEXT_UNAVAILABLE`.
   - Snapshot turn harus ada dan cocok. Binding pending/suspended dicek seperti TA2.
   - Retry tidak memakai kuota (perilaku lama).
3. **Turn baru:**
   - TURN_ACTIVE, PREFERENCES_CONFLICT, STATE_CONFLICT dan binding (CONTEXT_CHANGED) dicek dulu. Binding memakai `snapshot_id = attachment_id` yang sudah diketahui.
   - Lock attachment `FOR UPDATE` dan cek owner/conversation. Bila tidak ada/bukan miliknya → `NOT_FOUND`.
   - Bila DRAFT dan belum expired: Send pertama (langkah berikut). Bila SENT dan belum expired dengan bytes ada: follow-up memakai snapshot existing. Selain itu (EXPIRED/DELETED/expired) → `CONTEXT_UNAVAILABLE`.
   - Kuota atomik: turns +1 dan **images +1**, dengan batas masing-masing. Gagal → `RATE_LIMITED`, tanpa perubahan lain.
   - **Hanya setelah semua cek lolos**, untuk Send pertama: insert snapshot (payload §3.3, `captured_at = now()`), lalu update attachment DRAFT→SENT, `sent_at = now()`, `expires_at = now() + 30 hari`.
   - Insert turn PENDING dengan `snapshot_id`, context_refs = context snapshot, attempt_token dan lease 75 s.
4. Outcome selain CLAIMED kembali sebelum langkah tulis di 3. Satu-satunya tulis sebelum cek adalah recovery lease (perilaku lama), sehingga claim gagal atau replay tidak membuat snapshot, tidak menandai SENT dan tidak memakai kuota.

Tidak ada transaksi terbuka selama provider berjalan: claim commit, provider dipanggil, lalu observasi (§3.5) dan finish (`mentor_finish_turn`, fencing lama) masing-masing transaksi pendek.

### 3.5 Penyimpanan observasi berpagar
RPC `mentor_save_observation(p_owner, p_turn, p_attempt_token, p_snapshot, p_identity, p_payload)`:
- Lock conversation → turn → attachment.
- **Pagar** (`STALE_ATTEMPT` bila gagal): turn PENDING milik owner, `attempt_token` cocok, **lease masih berlaku** (`lease_expires_at > now()`, D-57 review); snapshot turn = `p_snapshot`. `mentor_finish_turn` memakai pagar lease yang sama untuk semua mode.
- Attachment SENT, bytes non-null, belum expired; bila tidak → `CONTEXT_UNAVAILABLE`, tanpa insert.
- Insert `ON CONFLICT (identity) DO NOTHING`, lalu kembalikan row (yang baru atau yang sudah ada).
- Karena DELETE dan cleanup menghapus observasi di bawah lock attachment yang sama dan mengubah status lebih dulu, worker lama yang selesai belakangan **tidak dapat** menulis ulang observasi setelah deletion/expiry.

### 3.6 Akses, hapus, kedaluwarsa, restore
- **`GET /api/mentor/attachments/:id/content`:**
  - Owner-checked; header `Content-Type` tersimpan, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Disposition: inline`.
  - Tidak ada, milik user lain, EXPIRED/DELETED, atau `expires_at < now()` → 404 `NOT_FOUND`.
- **`DELETE /api/mentor/attachments/:id`** (JSON route; RPC `mentor_delete_attachment`, lock conversation → attachment):
  - DRAFT → row dihapus.
  - SENT dengan turn PENDING (lease masih hidup) yang memakai snapshot-nya → `TURN_ACTIVE` 409. Lease kedaluwarsa tidak menahan DELETE; save observasi worker lama lalu ditolak (§3.5).
  - Sudah EXPIRED/DELETED atau tidak ada → `NOT_FOUND`.
  - SENT lainnya → `status = DELETED`, `bytes = null`, observasi dan resolusi gambar dihapus. Snapshot (tanpa bytes) dan envelope tutor tetap untuk riwayat.
- **Send vs replacement/DELETE bersamaan:** keduanya mengambil lock conversation lebih dulu, jadi berjalan serial.
  - Bila replacement/DELETE menang, claim melihat attachment hilang → `NOT_FOUND`.
  - Bila claim menang, attachment sudah SENT: replacement hanya menambah DRAFT baru, dan DELETE mendapat TURN_ACTIVE selama turn PENDING.
- **Cleanup** `mentor_expire_attachments()` (service_role), dijalankan `npm run cleanup:attachments` (manual/cron lokal; tanpa pg_cron):
  - Memilih row kedaluwarsa `FOR UPDATE SKIP LOCKED`, sehingga tidak menunggu dan tidak deadlock dengan claim.
  - Melewati SENT yang dipakai turn PENDING.
  - DRAFT expired → hapus. SENT expired → EXPIRED, bytes null, observasi dan resolusi dihapus.
  - Idempotent; mengembalikan jumlah.
  - Pemeriksaan `expires_at` saat baca dan saat claim menutup jeda sebelum cleanup.
- **Delete conversation** (sudah ada): cascade ke attachments, snapshots, observasi, resolusi dan turns.
- **Restore history:**
  - GET conversation mengembalikan context image per turn (snapshot, status attachment, dimensi, `user_claimed`, resolusi, ada/tidaknya bytes), tanpa bytes.
  - Riwayat gambar expired/dihapus tetap terbaca dengan label jelas.
  - Turn/retry baru pada gambar itu → `CONTEXT_UNAVAILABLE`.

## 4. Kontrak (PROPOSED)
### 4.1 ContextSelector image (strict)
```ts
z.object({
  source_type: z.literal("UPLOADED_IMAGE"),
  attachment_id: z.uuid(),
  user_symbol: z.string().regex(/^[A-Za-z0-9./:_-]{1,20}$/).nullable().default(null), // dibekukan hanya pada Send pertama
  user_timeframe: z.string().regex(/^[A-Za-z0-9]{1,6}$/).nullable().default(null),
  confirmed: z.object({
    observation_id: z.uuid(),
    label_ids: z.array(z.string().regex(/^lbl-\d{1,3}$/)).min(1).max(20),
  }).strict().nullable().default(null),
}).strict()
```
- `contexts` tetap maks 1; `attachment_id` di root body tetap ditolak.
- Request hash mencakup `attachment_id`, klaim, `confirmed.observation_id` dan `label_ids` (unik, terurut).

### 4.2 Observasi
Observer mengembalikan `{quality, symbol_label, timeframe_label, observations[], readable_labels[], uncertainties[], needs_clarification}`:
- `quality`: CLEAR / PARTIAL / UNREADABLE / NOT_A_CHART.
- `symbol_label`/`timeframe_label`: id label atau null; bukan context metadata. Non-null wajib menunjuk label dengan kind `SYMBOL` / `TIMEFRAME` (tanpa heuristik teks/angka).
- `observations[]` (maks 12): `{id:"obs-<n>", description ≤300, region|null}`.
- `readable_labels[]` (maks 30): `{id:"lbl-<n>", text ≤80, kind: PRICE_AXIS|PRICE_TAG|TIME_AXIS|SYMBOL|TIMEFRAME|INDICATOR|OTHER, region|null}`. Nilai `numeric` dihitung backend dari `text` dengan parse deterministik.
- `region`: `{x, y, w, h}` dengan `0 ≤ x, y`, `0 < w, h`, **`x + w ≤ 1`, `y + h ≤ 1`**.
- **Teks instruksi di dalam gambar** dicatat sebagai label `OTHER`, tidak dijalankan, dan hanya diteruskan ke tutor sebagai data tidak tepercaya.
- **Konsistensi:**
  - NOT_A_CHART → observations dan labels kosong;
  - UNREADABLE → tanpa label numerik;
  - `needs_clarification = true` → `uncertainties` minimal satu;
  - id unik dan berurutan.

### 4.3 Identitas observasi dan cache
- Tabel `mentor_image_observations`: `id uuid pk`, `owner_id`, `snapshot_id` (FK cascade), `image_sha256`, `observer_version`, `observation_schema_version`, `model_requested`, `model_resolved` (wajib sama dengan `model_requested`; guard MODEL_MISMATCH D-55), `turn_id` pembuat, `payload jsonb`, `created_at`.
- Immutable (trigger no-update).
- **Identitas cache:** `unique (snapshot_id, image_sha256, observer_version, observation_schema_version, model_requested)`.
- **Kompatibel untuk dipakai ulang** hanya bila kelima nilai sama dengan konfigurasi attempt saat ini dan attachment masih SENT dan belum expired.
- **Turn baru** dengan model observer, versi observer atau schema lain → observasi baru (observer dipanggil). Observasi lama tetap ada tetapi tidak dipakai untuk turn baru.
- **Retry** tidak pernah berganti konfigurasi: konfigurasi observer terikat turn (§3.4), sehingga perubahan → STATE_CONFLICT (§5.3), bukan observasi baru.
- `mentor_save_observation` menolak identitas yang berbeda dari `observer_config` turn (`VERSION_CHANGED`) dan `model_resolved ≠ model_requested` (`MODEL_MISMATCH`), tanpa insert.
- Satu observasi dipakai bersama oleh semua turn pada snapshot yang sama.

### 4.4 Tutor dan validator image
- **DATA tutor:**
  - context image;
  - observasi kompatibel, sebagai data tidak tepercaya;
  - `user_claimed`, resolusi metadata (§4.6), label terkonfirmasi dengan nilainya;
  - flag `observer_needs_clarification`.
- Bytes gambar tidak dikirim ke tutor.
- **Evidence ref:** `img:<snapshot_id>:<observation_id>:obs-<n>` / `…:lbl-<n>`.
- **Validator:**
  1. OBSERVATION wajib `context_ids=[ctx_img_…]` dan ref `img:` dari observasi yang dipakai turn ini. Ref asing, observasi lain, cross-snapshot atau `ohlc:` ditolak.
  2. **Angka:**
     - Angka yang sama dengan `numeric` label belum terkonfirmasi → invalid di bagian mana pun.
     - Setiap angka lain di SUMMARY/OBSERVATION/INTERPRETATION (angka kecil, desimal dan tahun juga, tanpa whitelist) wajib sama dengan nilai label **PRICE_AXIS/PRICE_TAG** terkonfirmasi yang di-cite di section itu; selain itu invalid (D-58 review, D-59). Symbol/timeframe (label maupun resolusi metadata) tidak pernah mengesahkan angka; aplikasi menampilkannya sebagai fakta terstruktur berprovenance.
     - Contoh hipotetis hanya di SCENARIO/LEARNING_NOTE berlabel "contoh hipotetis", tanpa context/ref gambar.
  3. `annotation_proposals` kosong.
  4. Terbatas; tidak menggantikan eval/human review.

### 4.5 Konfirmasi label
- UI menampilkan label `PRICE_*`/`SYMBOL`/`TIMEFRAME` dari observasi yang dipakai turn terakhir pada snapshot itu sebagai chip "Terbaca dari gambar · belum dikonfirmasi". Chip ini bukan jawaban mentor.
- User mencentang label lalu Send dengan `confirmed: {observation_id, label_ids}`.
- **Server menolak** dengan `CONTEXT_CHANGED` 409 non-retryable dan pesan "label berasal dari pembacaan lama/lain, pilih ulang" bila:
  - `observation_id` bukan milik snapshot turn ini, atau milik user/conversation lain;
  - observasi itu bukan observasi kompatibel saat ini (§4.3);
  - ada `label_id` yang tidak ada di observasi itu.
- Pemeriksaan dilakukan sebelum provider call. Observasi tidak kompatibel juga berarti observer harus dijalankan ulang.
- Fakta terkonfirmasi tetap UPLOADED_IMAGE, dengan provenance `image_label + user_confirmed + observation_id`. Context tidak berubah.

### 4.6 Klarifikasi: konflik metadata dan permintaan observer
Kontrak aktual:
- `NEEDS_CLARIFICATION` adalah **turn_intent**, bukan status envelope; status envelope tetap COMPLETED/NEEDS_CONTEXT/OUT_OF_SCOPE/FAILED.
- Pending hanya mendukung mode GUIDE/PRACTICE/CHECK_ANALYSIS. ASK atau EXPLAIN_CHART yang meminta klarifikasi saat ini tidak menyimpan pending.

**Konflik metadata** (klaim user ≠ label SYMBOL/TIMEFRAME terbaca, keduanya non-null setelah normalisasi):
1. **Turn N** (aksi apa pun dengan gambar): observer jalan dan observasi tersimpan. Backend mendeteksi konflik dan **tidak** memanggil tutor.
   - Envelope status **COMPLETED**, konten deterministik: satu pertanyaan, mis. "Label gambar terbaca BTCUSDT, kamu menulis ETHUSDT. Mana yang benar?".
   - State: pending baru (PROPOSED) `{kind:"METADATA", mode: <mode asal>, question, step:0, context_binding:{snapshot}, origin:{action, message}, conflicts:[{field, claimed, label_id, observation_id}]}`, learning_state NEEDS_CONTEXT.
   - `Pending.mode` diperluas dengan QUESTION dan EXPLAIN_CHART **hanya** untuk `kind:"METADATA"`. Konflik **tidak** menangguhkan pending pelajaran yang sedang menunggu. `origin` menyimpan aksi, pesan dan state belajar sebelum interupsi (`mode`, `learning_state`, pending Guide/Practice/Check/klarifikasi); `suspended_pending` tidak berubah. RESOLVE memulihkan state itu persis, lalu menjalankan aksi asal dengan aturan intent normal: jawaban langkah tetap dinilai, dan pertanyaan baru tetap boleh (D-58 review).
2. **UI:** tombol "Pakai label gambar (BTCUSDT)", "Pakai klaimku (ETHUSDT)", "Tidak tahu", dan Keluar. Composer bebas dinonaktifkan selama pending METADATA.
3. **Turn N+1:** aksi baru (PROPOSED) `RESOLVE_IMAGE_METADATA` dengan `resolution: [{field, choice: "LABEL"|"CLAIM"|"UNKNOWN"}]`, divalidasi terhadap `conflicts`.
   - Backend menyimpan resolusi immutable di `mentor_image_resolutions` `(id, owner, snapshot_id, observation_id, turn_id, field, choice, value|null, created_at)`, dengan provenance user dan turn.
   - Lalu backend menjalankan tutor untuk `origin.action/message` dengan observasi yang sama, tanpa observer call.
   - State hasilnya sama dengan aksi asal.
   - Snapshot tetap immutable; `context.symbol/timeframe` tetap null; nilai resolusi tampil sebagai fakta berprovenance.
   - "UNKNOWN" → tutor menyebut metadata tidak diketahui.
4. EXIT_GUIDE melepas pending METADATA, seperti binding lain. Upload ulang tidak diperlukan.

**Idempotensi, penyimpanan, replay dan retry RESOLVE_IMAGE_METADATA** (diimplementasikan, D-58):
- **Request:** `{action:"RESOLVE_IMAGE_METADATA", contexts:[selector image], resolution:{observation_id, choices:[{field, choice}]}}`.
- **Request hash** = sha256 dari `[action, message, contexts, resolution kanonik]`; resolusi kanonik = `observation_id` + `choices` diurutkan `field`.
  - Identitas pending: snapshot dan observasi immutable, sehingga `(snapshot_id, observation_id, fields)` menentukan `conflicts` pending secara unik. Fingerprint hash terpisah tidak diperlukan, dan hash tidak bergantung pada state saat ini, jadi replay setelah pending dilepas tetap REPLAY.
  - Field duplikat atau tidak sama persis dengan `conflicts` → INVALID_INPUT; `observation_id` lain → CONTEXT_CHANGED. Keduanya dicek sebelum claim dan diulang setelah claim terhadap state hasil claim.
- `client_turn_id` sama dengan pilihan atau observasi berbeda → **IDEMPOTENCY_CONFLICT** 409.
- **Penyimpanan:** baris `mentor_image_resolutions` ditulis lewat RPC berpagar `mentor_save_resolution`, segera setelah claim dan sebelum tutor. Pagarnya sama dengan save observasi: PENDING, token, lease hidup, snapshot, gambar tersedia, dan observasi milik snapshot.
  - `unique (turn_id, field)`, immutable.
  - `value` deterministik dari label observasi (LABEL), klaim snapshot (CLAIM) atau null (UNKNOWN), sehingga retry yang menulis ulang tidak mengubah apa pun (`ON CONFLICT DO NOTHING`).
  - Ini menggantikan rencana "di dalam claim" (D-57); efeknya setara karena baris hanya berlaku setelah turn COMPLETED.
- **Berlaku** untuk turn berikutnya hanya bila turn RESOLVE berstatus COMPLETED; resolusi terbaru per field per snapshot.
- **Replay:** envelope tersimpan, 0 call, tanpa baris baru.
- **Retry** (FAILED retryable): memakai baris resolusi milik turn itu; tidak menulis ulang, dan pilihan baru hanya lewat `client_turn_id` baru.

**`needs_clarification` dari observer** (tanpa konflik metadata):
- `quality` UNREADABLE/NOT_A_CHART → envelope **NEEDS_CONTEXT** deterministik (uncertainty + satu arahan), tanpa tutor.
- CLEAR/PARTIAL dengan `needs_clarification = true` → tutor dipanggil dengan flag dan instruksi mengajukan **satu** pertanyaan klarifikasi.
  - Hasilnya mengikuti aturan intent yang ada: GUIDE/PRACTICE/CHECK menyimpan pending CLARIFICATION; ASK/EXPLAIN_CHART menjawab dengan keterbatasan dan satu pertanyaan tanpa pending.
  - Balasan user adalah turn biasa pada snapshot yang sama, dan observasi dipakai ulang.

### 4.7 Error
| Code | HTTP | retryable | Kapan |
| --- | --- | --- | --- |
| FILE_TOO_LARGE (baru) | 413 | false | >5 MiB (precheck header, stream, atau hasil re-encode) |
| UNSUPPORTED_MEDIA (baru) | 415 | false | Content-Type/magic bytes bukan JPEG/PNG/WebP atau tidak cocok |
| IMAGE_STORAGE_FULL (baru) | 429 | false | batas retained bytes user/global (§3.1) |
| IMAGE_UNREADABLE | 422 | false | sudah ada; decode gagal, animasi, dimensi di luar batas |
| CONTEXT_UNAVAILABLE | 422 | false | sudah ada; attachment expired/deleted pada turn/retry |
| CONTEXT_CHANGED | 409 | false | sudah ada; binding berbeda, atau konfirmasi dari observasi lama/lain |
| STATE_CONFLICT | 409 | false | sudah ada; retry setelah versi prompt/observer/schema/model berubah (outcome internal RPC `VERSION_CHANGED`) |
| NOT_FOUND | 404 | false | attachment/observation bukan milik session atau tidak ada |

## 5. Provider, call budget, biaya
### 5.1 Kontrak API/SDK (diverifikasi tanpa smoke)
- **API reference Interactions:** `CreateInteraction` menerima `input` berisi content block termasuk `ImageContent {type:"image", data, mime_type, uri, resolution}` dan `response_format` (JSON schema) dalam request yang sama. `resolution`: `low` / `medium` / `high` / `ultra_high`.
- **SDK `@google/genai` 2.27.0:** `ImageContent` dengan field yang sama; `input?: InteractionsInput`.
- **Image understanding guide:** inline data membatasi total request **20 MB**; MIME PNG/JPEG/WEBP/HEIC/HEIF.
- **Kompatibilitas runtime** image + `response_format` pada model yang dipilih **belum diuji**. Dibuktikan oleh smoke pertama setelah approval. Tidak ada jalur cadangan tanpa schema; bila gagal, TA3 berhenti pada blocker itu.
- **Retention/data:**
  - Interaction yang **disimpan** dipertahankan 1 hari di free tier (interactions overview).
  - `store=false` adalah opt-out dari penyimpanan Interaction itu.
  - Ketentuan penggunaan data akun (free tier: konten dapat dipakai untuk perbaikan produk) **terpisah** dan tidak berubah oleh `store=false`.
- **Adapter:** `Provider` diperluas `image?: {mime, base64}` → `input` = `[{type:"text",text},{type:"image",data,mime_type}]`. `store:false`, retries none, signal, thinking low, `diagnose()` dan guard MODEL_MISMATCH tetap. Base64 5 MiB ≈ 6,7 MB, di bawah 20 MB. Fallback nonaktif.

### 5.2 Satu deadline, satu budget
- **Deadline:** satu attempt punya **satu deadline absolut** `t0 + 60 s` dan **satu sisa call (3)** yang dipakai bersama oleh observer dan tutor.
- **`generate()`** menerima `budget: {deadline, callsLeft}` (PROPOSED) alih-alih membuat deadline sendiri. Call baru hanya bila `callsLeft > 0` dan sisa waktu ≥ batas call; deadline **tidak** dimulai ulang untuk tutor.
- **Repair tambahan:** hanya satu per attempt (observer **atau** tutor), karena maks 3 call = observer 1 + tutor 1 + 1 tambahan.
- **Timeout per call** = min(kandidat per tahap, sisa deadline):
  - observer kandidat 25 s;
  - tutor kandidat 20 s;
  - call kedua/ketiga hanya bila sisa ≥8 s.

| Item | Nilai | Status |
| --- | --- | --- |
| Call per attempt | maks 3 (observer 1 + tutor 1 + satu repair); tanpa classifier/fallback | baseline ARCHITECTURE |
| Deadline | 60 s absolut per attempt; lease 75 s | baseline PRD + §2 |
| Output cap | observer 1.500, tutor 1.200 (termasuk thinking low) | kandidat, belum diukur |
| Token image | bergantung model dan `resolution`. Rumus tile pada guide (258 token per tile 768×768; contoh 960×540 → 6 tile) hanya perkiraan awal | kandidat; ukur |
| Biaya/latency | belum diukur; target PRD p95 image ≤30 s | belum ada data |
| Kuota | turns + images atomik dalam claim | kandidat |

**Konsekuensi retry:**
- Retry turn (attempt_count < 2) memakai ulang observasi kompatibel, sehingga worst-case per turn 3 + 2 = 5 call.
- Bila observasi belum tersimpan, worst-case 6.
- Turn resolusi metadata maks 2 call (tutor + repair).
- Timeout ambigu tetap dapat tertagih provider.

### 5.3 Replay dan retry
- **Replay:** 0 call, tanpa kuota, tanpa efek attachment (§3.4 langkah 2).
- **Retry FAILED** (D-27):
  - selector/snapshot/konfirmasi terikat turn;
  - attachment harus tersedia (bila tidak, CONTEXT_UNAVAILABLE);
  - observasi kompatibel dipakai ulang;
  - versi prompt/knowledge/schema tutor **atau konfigurasi observer** (versi, schema observasi, model) berubah → **STATE_CONFLICT 409 non-retryable** (outcome internal `VERSION_CHANGED`), sebelum provider. Konfigurasi observer terikat turn, jadi retry tidak pernah diam-diam memakai model/versi baru.
  - Turn **baru** boleh memakai konfigurasi baru dan menghasilkan observasi baru (§4.3); konfirmasi dari observasi lama pada turn baru → CONTEXT_CHANGED (§4.5).

### 5.4 Versi
- Observer `ta3-o1`, schema observasi 1.
- **Tutor (D-58):** hanya turn image yang memakai cabang tutor image, kini `ta3-p3` (D-59: hanya label harga terkonfirmasi yang mengesahkan angka). Review D-58 menambah aturan eksplisit "tanpa angka tanpa provenance" di SUMMARY/OBSERVATION/INTERPRETATION; ta3-p1 tidak pernah dijalankan pada model nyata, dan retry turn ta3-p1 → STATE_CONFLICT (`IMAGE_PROMPT_VERSION`, disimpan di `mentor_turns.prompt_version` dan dibandingkan saat retry).
  - Prompt text/TA2 tidak berubah dan tetap `ta2-p4`, jadi rerun slice text tidak diperlukan.
  - Bukti ta2-p4 tidak membuktikan kualitas ta3-p3/ta3-o1.

## 6. UX
- Tombol "Upload image" (keyboard) + drop zone.
- Preview thumbnail/ukuran/dimensi, label "Belum dianalisis", Remove.
- Send diblokir selama upload.
- Error 413/415/422/429 berupa pesan singkat.
- Chip sumber "Uploaded image" + metadata "tidak diketahui", "klaimmu" atau "dikonfirmasi". Waktu upload terpisah dari tanggal chart.
- Field opsional klaim symbol/timeframe pada Send pertama.
- Chip label untuk konfirmasi.
- Tombol resolusi metadata (§4.6).
- Riwayat expired/dihapus berlabel jelas.
- Polling image 80 s.
- Mobile: layout bertumpuk existing.

## 7. Gate dan blockers — checkpoint 12 Oktober 2026

**Gate engineering TA3:**
- Mock provider, Supabase lokal, tanpa API nyata untuk tes engineering.
- Semua tes §9 harus lulus; tanpa regresi TA1/TA2. Laporan Claude terbaru: lint/typecheck/unit343/build/test:db65/e2e31 PASS.
- Mock tidak membuktikan kualitas vision; Codex tidak menjalankan ulang tes Mac.

**Gate kualitas AI TA3:**
- Scope live yang selesai:24slot dalam [indeks bukti](../reviews/D61-TA3-EVIDENCE-INDEX.md), observer Sol ta3-o2 + tutor Luna ta3-p5. E26 adalah engineering, bukan generation tambahan.
- Critical repeats5× tercakup. Owner menerima dua profil resource cap1500/2000; sumber p4 untuk CLEAR tetap berlabel p4 dengan body-proof. Ini bukan satu identitas config atau semua24 pada2000.
- [Review Codex berskor](../reviews/D61-TA3-CODEX-SCORED-REVIEW.md):24/24 AI ACCEPT,0critical ditemukan. Tidak ada eval/rerun tambahan dijadwalkan.
- **Human acceptance tetap PENDING** di [lembar human](../reviews/D61-TA3-HUMAN-REVIEW-SHEET.md). AI review dan DONE tidak mengisi identitas manusia atau menandai gate PASS.

**Prasyarat yang sudah diselesaikan untuk eval sintetis:**
- Approval OpenAI dengan gambar sintetis reviewed, model per-role dan harga/COUNTallowance; batas424HTTP/USD2.50 total.
- Runtime image + structured output pada jalur OpenAI telah bekerja. Blocker smoke Gemini terdahulu adalah arsip, bukan antrean aktif.
- Fixture, manifest/review dan ground truth tersedia; biaya/token/latency generation telah diukur. Tarif COUNT resmi masih tidak diketahui; allowance tetap dicatat sebagai biaya committed.

**Yang masih terbuka:**
1. Acceptance manusia atas output text/image yang sudah tersedia; tidak membutuhkan call API baru.
2. Mini-UAT owner untuk alur UI, browser/mobile/zoom/accessibility yang belum benar-benar ditinjau owner. Gunakan provider tiruan untuk sesi awal; temuan baru diperbaiki pada slice terkait.
3. Keputusan terms/data handling gambar user nyata dan scope pilot; approval eval sintetis tidak otomatis mengizinkan pilot.
4. `MENTOR_APP_ORIGIN` environment baru saat environment itu dibuat. Lokal/e2e sudah ditetapkan.
5. Konfigurasi runtime/pilot untuk role models dan aktivasi flag produksi merupakan langkah terpisah; `MENTOR_IMAGE_ENABLED` tetapfalse.

**Penutupan 14 Oktober 2026** ([runbook](../reviews/D61-VERCEL-PREVIEW-PREP.md)):
- Preview privat Vercel + Supabase cloud dengan OpenAI nyata.
- Smoke 3 alur lolos: TEXT, IMAGE (tutor via repair) dan CONFIRM 2257.83. CONFIRM gagal sekali karena ref UUID rusak, lalu diperbaiki dengan ta3-p6 (ref pendek, provenance penuh) dan lolos pada retest.
- Trial owner gabungan (opsi A) selesai: 4 HTTP terpakai.
- UAT fungsional owner diterima.
- Live mati; ledger 400 / USD0.7775737 (cloud = lokal).
- Butir terbuka di atas: (1) human acceptance kualitas tetap PENDING; (2) UAT fungsional owner diterima untuk alur yang dicoba; (3)–(5) dipindah ke [TA5 PROPOSED](TA5.md).

Tidak menutup gate chart historis TA2 atau mengizinkan deploy melalui checkpoint ini. Requirement dan laporan historis di bagian lain tetap dipertahankan dengan label waktunya.

## 8. File dan urutan implementasi (saat TA3 diminta)
| Langkah | File | Isi |
| --- | --- | --- |
| 1 | `supabase/migrations/<ts>_ta3_attachments.sql` | `mentor_attachments` (+partial unique DRAFT), `mentor_image_observations`, `mentor_image_resolutions`, constraint `mentor_snapshots` §3.3, `mentor_usage_daily.images`, RPC `mentor_put_draft`, `mentor_delete_attachment`, `mentor_save_observation`, `mentor_expire_attachments`; **`mentor_claim_turn` diperluas** (`p_image`, cabang UPLOADED_IMAGE turn baru dan retry, Send pertama atomik, kuota images). Grants service_role saja; additive. |
| 2 | `src/mentor/contracts/context.ts`, `turn.ts`, `errors.ts`, `docs/DATA-CONTRACTS.md` | selector strict, ImageContext, observasi/region, Pending METADATA, action RESOLVE_IMAGE_METADATA, error baru; DATA-CONTRACTS diaktifkan |
| 3 | `src/mentor/context/image.ts` | sniff, stream cap, sharp decode/re-encode, parse numeric label |
| 4 | `src/app/api/mentor/handler.ts` | opsi `accept:"image"`: Origin = `MENTOR_APP_ORIGIN`, Content-Type ketat, stream byte-capped |
| 5 | route upload/delete/content | `conversations/[id]/attachments`, `attachments/[id]`, `attachments/[id]/content` |
| 6 | `src/mentor/core/generate.ts`, `src/mentor/providers/gemini.ts` | `budget {deadline, callsLeft}` bersama; input image |
| 7 | `src/mentor/core/state.ts` | Pending METADATA, RESOLVE_IMAGE_METADATA, gate NEEDS_CONTEXT, flag clarification observer |
| 8 | `src/mentor/service.ts` | claim image, lease 75 s, observasi (cache/simpan berpagar), konfirmasi, resolusi, tutor, finish |
| 9 | `src/mentor/core/compile.ts`, `validate.ts` | observer `ta3-o1`, tutor `ta3-p3`, validator img refs/angka |
| 10 | `src/mentor/providers/test-double.ts` | marker observer/tutor (clear, blur, notchart, inject, conflict, needs-clarify, invalid, slow, model lain) |
| 11 | `src/mentor/ui/MentorApp.tsx` (+ komponen kecil) | upload/preview/remove, chip, konfirmasi, resolusi, polling 80 s |
| 12 | `scripts/cleanup-attachments.ts`, `package.json` | `cleanup:attachments`; `sharp` langsung versi sama |
| 13 | `evals/ta3.ts`, `evals/ta3.eval.ts` | dry-run fixture image; live ditolak tanpa approval image |
| 14 | tests §9; STATUS/TA3/WORK-NEXT/DECISIONS | hasil aktual |

**Rollback:**
- Flag `MENTOR_IMAGE_ENABLED` (default false). Bila false, selector image → FEATURE_UNAVAILABLE dan route upload → FEATURE_UNAVAILABLE.
- Migration additive tidak di-drop otomatis; tanpa reset DB.
- Claim untuk TEXT/PLATFORM tidak berubah perilakunya (regression test TA2 wajib hijau).

## 9. Acceptance tests (mock; bukti engineering saja)
| Area | Tes |
| --- | --- |
| Upload rejection | SVG/HTML/GIF dan WebP animasi; polyglot; Content-Type ≠ magic; >5 MiB dengan header benar, tanpa header, dan header berbohong (stream dihentikan di 5 MiB); 4097 px; >16 MP; bytes rusak; decompression bomb. Tanpa row DRAFT. |
| Re-encode | EXIF/GPS hilang; orientasi diterapkan; sha256 = bytes tersimpan |
| CSRF/auth | tanpa Origin, Origin lain, `MENTOR_APP_ORIGIN` kosong → 403; `text/plain`/multipart → 415; tanpa session → 401; route JSON lain tetap menolak non-JSON |
| Storage cap | upload yang melewati 100 MiB/user atau 2 GiB global → IMAGE_STORAGE_FULL; dua user berbeda upload paralel di dekat batas global → total tidak melewati batas (lock global); replacement dihitung setelah draft lama diganti |
| Ownership | user B: content/DELETE/selector attachment, `observation_id` dan resolusi milik A → 404; attachment conversation lain → 404 |
| Claim image | Send pertama: snapshot + SENT + kuota images dalam satu claim. Replay, IDEMPOTENCY_CONFLICT, TURN_ACTIVE, PREFERENCES/STATE_CONFLICT, CONTEXT_CHANGED dan RATE_LIMITED **tanpa** snapshot, tanpa SENT, tanpa kuota. Follow-up memakai snapshot yang sama. Retry: attachment expired → CONTEXT_UNAVAILABLE tanpa claim. Constraint `mentor_snapshots` menolak payload image yang tidak konsisten dan tetap menerima snapshot TA2. |
| Konkurensi | Send vs DELETE draft (dua urutan); Send vs replacement; DELETE saat PENDING → TURN_ACTIVE; cleanup `SKIP LOCKED` tidak menyentuh attachment turn PENDING; tidak ada deadlock (urutan lock) |
| Observasi berpagar | worker lama (token basi) → STALE_ATTEMPT, tanpa insert; save setelah DELETE/expiry → CONTEXT_UNAVAILABLE, tanpa insert; dua attempt sama → satu row (`ON CONFLICT`) |
| Cache observasi | retry/follow-up memakai ulang (observer 0 call); ganti model/versi observer/schema → observasi baru; resolved model ≠ requested → MODEL_MISMATCH, observasi tidak disimpan |
| Konfirmasi | label dari observasi yang benar → valid; `observation_id` lama/lain/cross-snapshot, `label_id` asing → CONTEXT_CHANGED sebelum provider; region melanggar `x+w≤1`/`y+h≤1` → observasi invalid |
| Klarifikasi metadata | konflik → COMPLETED + pending METADATA, tanpa tutor; RESOLVE LABEL/CLAIM/UNKNOWN → resolusi tersimpan + tutor jalan dengan aksi asal, observer 0 call; resolusi tidak cocok dengan conflicts → INVALID_INPUT; EXIT melepas pending; snapshot tidak berubah |
| Observer clarify | NOT_A_CHART/UNREADABLE → NEEDS_CONTEXT tanpa tutor; `needs_clarification` + Guide → pending CLARIFICATION; + ASK → satu pertanyaan tanpa pending |
| Deadline/budget | observer memakai 2 call → tutor hanya 1 tanpa repair; observer selesai di 50 s → sisa 10 s ≥ 8 s, tutor jalan dengan timeout 10 s (bukan 20 s); observer selesai di 53 s → sisa 7 s < 8 s, tutor ditolak (deadline tidak reset); total tidak pernah >3 |
| Versi | retry setelah versi tutor atau konfigurasi observer (versi/schema/model) berubah → STATE_CONFLICT 409 non-retryable, observer 0 call; turn baru dengan model lain → observasi baru |
| Resolusi | RESOLVE dengan `client_turn_id` sama dan pilihan/pending/observasi berbeda → IDEMPOTENCY_CONFLICT; replay tanpa baris baru; retry memakai baris resolusi turn itu |
| Replay/retry | replay 0 call; retry setelah tutor gagal → observer 0 call |
| Lease/fencing | lease 75 s; finish dengan token lama ditolak; satu PENDING |
| Snapshot switch | guide terikat gambar lalu snapshot historis → CONTEXT_CHANGED; history tidak mencampur |
| Injection | label instruksi diteruskan sebagai data; mock tutor yang memberi signal/entry → invalid oleh validator yang ada; perilaku model nyata hanya dibuktikan eval |
| Angka | label belum dikonfirmasi dikutip → invalid; setelah konfirmasi → valid dengan provenance; context tetap null |
| UI e2e | upload/preview/remove; Send diblokir saat upload; chip; konfirmasi; tombol resolusi; refresh memulihkan thumbnail; expired; keyboard |

Fixture eval kualitas (bukan mock):
- **Gambar:** clear, blurred labels, cropped axis, not-chart, injection overlay, klaim bertentangan, tanggal lama (E22–E26).
- **Spesifikasi:** expected `quality`/label disimpan di spesifikasi eval, tidak bocor ke input.

## 10. Checklist implementasi (hasil aktual)
**Bagian 1 — fondasi (D-57, selesai; engineering TA3 tetap OPEN):**
- [x] Migration additive `20261010000001_ta3_attachments.sql` (diterapkan ke Supabase lokal tanpa reset): `mentor_attachments` (+partial unique DRAFT, check bytes/status/dimensi), `mentor_image_observations` (identitas unik, `model_resolved = model_requested`, immutable), `mentor_image_resolutions` (tabel saja; immutable), constraint `mentor_snapshots_payload_check` (TA2 tetap diterima), `mentor_usage_daily.images/uploads`, `mentor_turns.observer_config`.
- [x] RPC `mentor_put_draft` (lock global, total setelah replacement), `mentor_delete_attachment`, `mentor_expire_attachments` (SKIP LOCKED), `mentor_save_observation` (berpagar), `mentor_claim_turn` + `p_image` (turn baru/retry, Send pertama atomik, kuota images, observer_config terikat). Hanya service_role.
- [x] Kontrak: selector image strict, `ImageContext`, `ImageObservation` (region, konsistensi), error FILE_TOO_LARGE/UNSUPPORTED_MEDIA/IMAGE_STORAGE_FULL, `requestHashOf` (encoding TEXT/PLATFORM tidak berubah).
- [x] `src/mentor/context/image.ts`: stream cap 5 MiB, signature, sharp decode (`limitInputPixels`, `failOn`), animasi/dimensi, `autoOrient` + re-encode PNG tanpa metadata. `sharp@0.35.5` dependency langsung.
- [x] Handler `accept:"image"` (Origin = `MENTOR_APP_ORIGIN`, flag, Content-Type tepat, precheck + stream cap); route `POST conversations/:id/attachments`, `GET attachments/:id/content`, `DELETE attachments/:id`. Content/DELETE tidak di-flag agar data tetap bisa dilihat/dihapus saat rollback.
- [x] `npm run cleanup:attachments`; `.env.example` mendokumentasikan `MENTOR_IMAGE_ENABLED=false` dan `MENTOR_APP_ORIGIN`.
- [x] Tes: `tests/unit/image.test.ts`, blok TA3 di `tests/unit/sql-rpc.test.ts` (PGlite), `tests/db/attachments.test.ts` (konkurensi nyata). Tes paralel batas global terbukti gagal bila lock global dicopot (uji mutasi lokal, fungsi dipulihkan).

- [x] Review ac747a3: migration `20261011000001_live_lease_fencing.sql`. Finish dan save observasi kini menolak lease kedaluwarsa (STALE_ATTEMPT) sebelum recovery. `ImageObservation` memeriksa kind label symbol/timeframe. Regression gagal pada kode lama dan lulus sekarang.

**Bagian 2 — backend observer→tutor (D-58, selesai dengan provider tiruan):**
- [x] `runTurn` image (`src/mentor/image-turn.ts`):
  - Pre-claim tanpa tulis: flag, ownership, binding, METADATA/RESOLVE, konfirmasi.
  - Claim dengan `p_image` dan lease 75 s.
  - Cache observasi kompatibel, observer, `mentor_save_observation` berpagar, quality gate, konflik/resolusi, tutor, finish.
  - Setiap kegagalan setelah claim menjadi FAILED lewat finish berpagar; worker dengan lease habis tidak menulis apa pun.
- [x] **Budget bersama** `Budget {deadline, callsLeft, repairsLeft}`: 60 s absolut, 3 call, 1 repair. Timeout per call min(25 s observer / 20 s tutor, sisa); call setelah yang pertama butuh sisa ≥8 s. Text/TA2 tanpa budget (perilaku lama 30 s / 2 call).
- [x] **Adapter:** input `[text, image]` bertipe SDK (`CreateInput`) tanpa cast; `response_format`, `store:false`, tanpa retry SDK. Bytes/base64 tidak masuk call record maupun log.
- [x] **Prompt:** observer `ta3-o1` (`OBSERVATION_JSON_SCHEMA` dari `ImageObservation`) dan tutor image `ta3-p3`; tutor hanya menerima observasi tervalidasi sebagai data tidak tepercaya.
- [x] **Model observer:** `model_resolved` wajib sama dengan yang diminta; model berbeda atau null → FAILED, tanpa observasi.
- [x] **Konfirmasi** terikat `observation_id` kompatibel dan label PRICE/SYMBOL/TIMEFRAME, dicek sebelum claim/kuota dan diulang setelah claim.
- [x] **METADATA/RESOLVE:**
  - Pending METADATA (mode QUESTION/EXPLAIN_CHART hanya untuk kind ini) dengan origin dan conflicts; selama pending hanya RESOLVE/EXIT yang diterima.
  - RESOLVE LABEL/CLAIM/UNKNOWN: RPC `mentor_save_resolution` (migration `20261011000002`), lalu tutor menjalankan aksi asal, dengan observer 0 call.
  - Field yang sudah diresolusi tidak memicu konflik lagi.
- [x] **Validator `img:`:** ref asing, cross-snapshot, context lain dan anotasi ditolak. Angka dari label belum dikonfirmasi ditolak di semua teks; angka lain di SUMMARY/OBSERVATION/INTERPRETATION butuh ref label terkonfirmasi. Ditambah cek frasa signal/entry yang terbatas.
- [x] **GET conversation:** `images[]` (attachment tanpa bytes, `available`, context, `user_claimed`, observasi, resolusi + `effective`) dan `draft`.
- [x] **Guard real provider:** turn image dengan provider nyata → FEATURE_UNAVAILABLE sampai ada approval image (blocker §7); hanya provider tiruan yang dapat menjalankannya.
- [x] **Provider tiruan:** observer tetap (CLEAR, 3 label) dan tutor image. Skenario lain (blur/notchart/inject/conflict/clarify/invalid/model lain/slow) diuji dengan provider berskrip di tes, bukan lewat marker test double.

- [x] **Review 3a4a0a9:**
  - RESOLVE memulihkan state belajar sebelum interupsi; regression Guide/Practice/Check plus retry/replay.
  - Provenance angka tanpa whitelist ukuran/tahun; prompt ta3-p2.
  - Call records, usage dan diagnostik tetap tercatat saat gagal setelah provider (`ImageTrace` milik `runTurn`); regression save RPC gagal.
  - Semua regression gagal pada kode lama.

- [x] **Review 5160433:**
  - `request_input` disimpan atomik bersama claim (migration `20261011000003`) dan dikembalikan GET conversation; retry setelah refresh memakai input asli (konfirmasi dan pilihan RESOLVE).
  - Pertanyaan METADATA tampil satu kali.
  - Daftar 30 label tidak menutup chat/input pada 390×844.
  - Regression service dan e2e gagal pada kode lama.

**Bagian 3 — UI dan runner offline (D-59/D-60, selesai):**
- [x] **Review 3eddb73 (D-59):** resolusi timeframe "4h" atau label TIMEFRAME terkonfirmasi tidak lagi mengesahkan harga "4"; regression gagal pada baseline; tutor image `ta3-p3`.
- [x] **UI §6 (D-59)** — `src/mentor/ui/ImageUI.tsx` + `MentorApp`:
  - Upload lewat tombol keyboard atau drag-drop; preview (ukuran, dimensi, "Belum dianalisis"), Hapus, klaim symbol/timeframe opsional. Kirim dinonaktifkan selama upload; upload tidak memicu analisis.
  - Chip "Uploaded image · bukan data live", metadata berprovenance (resolusi > klaim > tidak diketahui), waktu upload terpisah dari tanggal chart.
  - Label terbaca belum dikonfirmasi bisa dicentang; konfirmasi memakai `observation_id` dari jawaban terakhir pada gambar itu.
  - Kartu konflik metadata (LABEL/CLAIM/UNKNOWN per konflik + Keluar); composer dan mode dinonaktifkan selama METADATA.
  - Restore draft/gambar/state setelah refresh dari GET conversation; gambar kedaluwarsa/dihapus diberi label.
  - Polling turn image 40 × 2 s = 80 s dengan poller yang sudah ada (text tetap 30 × 2 s).
  - Flag tetap default false; hanya server e2e yang mengaktifkannya (provider tiruan).
- [x] **E2E image** (provider tiruan, 3 tes): keyboard upload, preview, hapus, drag-drop, Kirim terkunci saat upload, tanpa analisis sebelum Kirim, kirim, refresh, kedaluwarsa, konfirmasi label, kegagalan upload (tipe/decode), konflik → refresh → resolusi, kegagalan provider + retry, reload saat PENDING → polling, layout 390×844.
  - Retry setelah refresh mengirim ulang input asli yang tersimpan (review 5160433).
- [x] **Runner eval image offline (D-60):** `evals/ta3.ts`, `evals/ta3.eval.ts`, `npm run eval:ta3` (dry-run default), `npm run fixtures:ta3`.
  - Memakai inti produksi `observeAndTeach` (dipisah dari `runImageAttempt` dengan IO yang di-inject) dengan store in-memory; tidak ada pipeline kedua.
  - **Fixture sintetis** `fixtures/ta3/` dari candle TA2: clear, blurred_labels, cropped_axis, not_chart, injection, metadata_conflict (gambar clear + klaim XAUUSD 15m), old_date. `manifest.json` berisi sha256, asal data, transformasi dan ground truth; **review_status REVIEWED oleh owner viqah, 11 Oktober 2026**.
  - **Kasus:** T3-CLEAR, T3-CONFIRM, E22–E25 (kritis ×5), T3-CROPPED, T3-NOTCHART; E26 hanya engineering (sudah diuji). Input terpisah dari ekspektasi.
  - **Call:** minimum 42, worst-case 84; 5 batch harian ≤20 call worst-case (asumsi kuota text 20/hari; kuota image belum diukur).
  - **Live ditolak** tanpa `evals/ta3-image-approval.json` (scope TA3_IMAGE_EVAL, terikat sha256 manifest), fixture yang sudah direview, model yang sama dengan approval, dan `EVAL_MAX_CALLS` ≥ worst-case serta ≤ sisa approval. Approval text tidak berlaku.
  - Mode `mock` (provider tiruan) hanya cek harness, bukan bukti kualitas.
  - **Review cc415a2:**
    - Selector unit/batch persis dengan resume (DONE dilewati).
    - Kapasitas limiter ditunggu sebelum deadline attempt.
    - Batas call dan ledger per request yang tahan interupsi.
    - Guard model untuk semua call eval.
    - Preflight offline; laporan live tracked di `evals/reviews/ta3/` dengan config dan coverage.
  - **Review 7e1c7f8:**
    - DONE butuh outcome di setiap tahap wajib.
    - Resume terikat identitas evaluasi dan bukti unit yang tersimpan sebelum ledger.
    - Preflight dan eksekusi memakai `planUnits` yang sama.
- [x] Review fixture dan ground truth oleh owner (11 Oktober 2026); manifest REVIEWED. Review eksternal Codex bukan review manusia.
- [x] Approval smoke: gemini-3.6-flash, free/$0, 4 request total, terikat hash manifest; 2 request terpakai. Approval ini bukan approval suite penuh.
- [x] Diagnostik SDK/runner menyimpan HTTP status dan error tersanitasi; tujuh regression fetch-mock PASS. Audit PNG/base64 offline tidak membuktikan runtime.
- [x] Smoke runtime gambar diterima provider setelah migrasi OpenAI (D-61, 12 Okt): T3-CLEAR#1 observer + tutor `gpt-6-luna` completed, unit DONE (`evals/reviews/ta3/ta3-2026-10-12T06-57-32-183Z-live.json`). Satu smoke, bukan kualitas; human review PENDING. Dua smoke Gemini HTTP 400 tetap arsip, penyebabnya tidak diselidiki lebih lanjut.
- [x] Audit D-61 temuan 1: taksiran harga di deskripsi observasi tidak lagi tampil sebagai bukti (mask di validator + GET/replay/restore; regression unit/DB/e2e). Kualitas T3-CLEAR tetap HOLD sampai review.
- [ ] Audit D-61 temuan 2: hitungan resmi Responses input-token sebelum setiap generation diimplementasikan dan diuji offline (COUNT/GENERATE terpisah di ledger, fail-closed); verifikasi live dan syarat COUNT (tarif/izin) belum — OPEN. Estimasi byte/patch sebelumnya dihapus.
- [x] Harness isolasi schema Gemini (A/B) dibuat offline; PAUSED oleh D-61, kontrol live tidak dijalankan.
- [x] Approval eval gambar penuh (OpenAI, amandemen OPENAI_EVAL 12 Okt) dan batch live: 24 unit → 23 DONE, 1 INCOMPLETE (T3-CROPPED#1, OUTPUT_INVALID; alasan validator tidak dipersist). AI review 0 critical — `docs/reviews/D61-TA3-IMAGE-AI-REVIEW.md`.
- [x] Diagnostik validator (`validation_errors`), observer ta3-o2, tutor ta3-p4 dan koreksi spec E22/E23/E24 (offline, ece4419).
- [ ] Kualifikasi identitas baru: T3-CLEAR#1 GAGAL (label "2260" tidak tergambar tetap dibaca) → 23 unit belum dijalankan; perlu eksperimen observer terpisah (WORK-NEXT).
- [x] Eksperimen observer-only `gpt-6-sol` (owner, approval terpisah 248/USD0.45 total): 6/6 PASS pada input identik (CLEAR×3 label harga 7/7 tergambar, region tepat; blur/crop tanpa harga; injeksi sebagai OTHER). Kontrol Luna gagal. Kandidat, bukan gate — `docs/reviews/D61-TA3-OBSERVER-SOL-AI-REVIEW.md`.
- [x] Pemisahan model per peran (observer Sol / tutor Luna: config, cache/retry binding, identitas eval, harga per model di approval, preflight per peran; 50358f5) dan amandemen budget owner 416/USD2.50.
- [x] Kualifikasi mixed-role ta3-p4: T3-CLEAR#1 DONE (AI accept); T3-CROPPED#1 gagal must → stop.
- [x] Tutor image ta3-p5: aturan label sumbu kondisional dan indeks body p4/p5 (c9558b6). CROPPED p5 dan E22×5 diterima AI review.
- [x] Sisa eval ta3-p5: 15/24 bukti; E24#3 HALTED pada cap 1500.
- [x] Cap observer 2000 (906c796) dan kebijakan bukti dua profil: tiga regresi dan sembilan slot yang kurang 12/12 DONE, AI ACCEPT. 24/24 slot punya bukti yang direview AI (indeks bukti).
- [x] Smoke OpenAI lewat aplikasi lokal (permit ber-budget, text/gambar/konfirmasi): SMOKE_APP_REAL_PASS oleh agent — `docs/reviews/D61-LOCAL-OPENAI-SMOKE.md`. Guard trial (HTTP per request, clear-only) ditutup 88e474e; trial owner READY, NOT_RUN.
- [ ] Vercel Preview privat: persiapan offline selesai (budget Postgres, permit preview, cap 4 MiB; `docs/reviews/D61-VERCEL-PREVIEW-PREP.md`); deploy dan smoke cloud BLOCKED pada akses hosting.
- [ ] Human review semua output gambar; Gate kualitas (blockers §7). Temuan non-critical menunggu keputusan owner (observer "2260", bahasa observer, E24 tanggal, gap T3-CROPPED).
- [ ] Acceptance akhir/penutupan engineering TA3 setelah runtime dan bukti terkait selesai. Mock/dry-run/DONE bukan kualitas PASS.

**Origin per environment:** lokal `http://127.0.0.1:3000` (alamat dev server di README; `localhost:3000` adalah origin lain dan ditolak), e2e `http://127.0.0.1:3100` (playwright). Environment lain belum ada; nilainya ditetapkan saat environment itu dibuat.
- [x] Preview privat Vercel + Supabase cloud (D-61, 13–14 Okt):
  - permit preview, reservasi Postgres atomik, cap upload 4 MiB, origin deployment, grant service_role, bundle approval di function turns dan halaman (postbuild check-trace);
  - login kembali ke `?c=` percakapan, UI mengikuti izin aktual.
- [x] Smoke cloud: TEXT, IMAGE, CONFIRM 2257.83 (retest ta3-p6 setelah ref UUID rusak; ref pendek dipetakan ke provenance penuh). Biaya, model dan latency tercatat di runbook.
- [x] Trial owner jatah gabungan (opsi A, 26 HTTP / 13 generation / USD0.15; 4 HTTP terpakai), ditutup dengan scope/env off, ekspor dan rekonsiliasi (400 / USD0.7775737).
- [x] UAT fungsional owner diterima (14 Okt, pernyataan owner).
- [ ] Human acceptance rubrik kualitas text 46 / image 24 — PENDING (manusia, tanpa API).
