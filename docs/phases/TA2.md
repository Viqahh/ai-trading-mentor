# TA2 — Satu chart historis dan tutor berbasis bukti
Prepared: 6 Oktober 2026 · D-37 · **SPEC REVIEWED — DEPENDENCIES OPEN / IMPLEMENTATION NOT_STARTED**
Otoritas: PRD FR-02/03/04/07/08/12/13; DATA-CONTRACTS §1/2/4/5/7; ROADMAP TA2.
Spec ini persiapan yang diminta saat menunggu kuota; bukan izin mulai kode TA2 atau memakai kandidat fixture yang belum reviewed dalam runtime. Review kontrak selesai 6 Oktober 2026 (D-38), basis kode cbc22ea; renderer dipilih pada D-40; fixture nyata dibuat D-41, diaudit/dikoreksi D-42 dan disetujui untuk pengembangan melalui review eksternal Codex pada D-43. Review manusia tidak lagi menjadi blocker fixture development, sesuai instruksi owner.

## 1. Goal dan dependency
Satu chart historis terstruktur dapat dipakai Explain Chart, Guide dan Check. Setiap jawaban merujuk snapshot immutable milik session, candle yang valid, waktu market dan source historis yang jujur.
TA1 Gate A PASS. Gate B ta1-p3 masih 0/43; ini tidak menghalangi menulis spec. Implementasi TA2 baru berjalan ketika fase tersebut diminta eksplisit, bug kritis TA1 yang ditemukan sudah ditangani, dan dependency dataset/renderer di bawah terselesaikan. D-43 menyelesaikan dependency review fixture untuk development; renderer sudah dipilih, verifikasi runtime/browser tetap tugas implementasi. Semua gate kualitas tetap wajib sebelum pilot, tanpa waiver.

## 2. Scope dan pengecualian
In: satu chart aktif, fixture OHLC historis reviewed, context adapter kecil, snapshot ownership, sumber/waktu/range, evidence validator, annotation anchors server, prompt chart dan UI absent/mismatch.
Out: live feed, host A/URUM connector, open tabs, pin/compare, upload/image observer, vendor data service baru, indikator baru yang tidak tersedia, vector retrieval, fine-tuning, perubahan VSignal, deploy/paid call otomatis.
Synthetic candles hanya untuk tests validator. Jangan melabeli angka sintetis sebagai harga market historis atau PLATFORM_DATA yang authoritative dalam UI/model eval.

## 3. Dependency dan status terkini
| Dependency | Yang dibutuhkan | Status |
| --- | --- | --- |
| OHLC reviewed | File, metadata/sumber/izin, periode/timezone, reviewer type/by/at + scope dan expected facts | D-43: WETH/USDC 1h APPROVED_FOR_DEVELOPMENT oleh Codex (agent); dependency fixture selesai; runtime belum dibuat |
| Chart renderer | lightweight-charts 5.2.1 dipilih dari docs/release resmi; API, native price markers dan atribusi di §3.1 | SELECTED_FOR_TA2; belum install/benchmark/browser |
| Eval chart | E17–E20 + fixture manifest reviewed; budget/data terms untuk request chart yang benar-benar akan dikirim | NOT_RUN / NOT_APPROVED |
| Materi kurasi | Approval subset trading lessons oleh manusia | 20 draft; tidak boleh dikutip sebagai curated |
| Source host | Tidak dibutuhkan untuk prototype fixture; tetap unknown sampai TA4 | UNAVAILABLE |

CSV/JSON historis dengan sumber berizin lebih baik daripada membuat feed baru. Fixture tidak boleh dianggap data sintetis yang disetujui dalam approval TA1: persetujuan data terms/budget chart harus dibaca ulang sebelum API nyata.

### 3.1 Dependency review D-40 (6 Oktober 2026; tanpa install/kode)
**Renderer dipilih untuk baseline: lightweight-charts 5.2.1**, release stable v5.2.1 (12 Agustus 2026). Ini pilihan implementasi saat TA2 diminta, belum package terpasang atau benchmark PASS.
- Pakai library langsung pada HistoricalChart client component, tanpa React wrapper/plugin renderer baru.
- API v5: createChart + addSeries(CandlestickSeries); data dari payload snapshot backend yang sama dengan tutor. Jangan memakai addCandlestickSeries/setMarkers dari contoh v4.
- createSeriesMarkers dengan SeriesMarkerPrice (position atPriceMiddle + price) mendukung anchor time/price dari resolver backend; maksimal 3 nomor. Level ref perlu anchor candle_id di manifest agar time juga diketahui; jangan menebak waktu level.
- Native autoSize, fitContent setelah data/resize, handleScroll=false dan handleScale=false untuk window tetap D-38. Library menerima UTCTimestamp dalam detik; converter dari ISO UTC hanya di boundary renderer. Jangan menggeser timestamp ke local timezone. Baseline display UTC eksplisit; timezone lain perlu formatter yang diuji.
- Chart adalah canvas; sediakan detail bukti/nomor di HTML dengan keyboard access. Library tidak menggantikan ownership/evidence validator. Cleanup chart.remove() saat unmount; tidak ada live feed/timer fetch.
- Lisensi library Apache-2.0: pertahankan LICENSE/NOTICE dan atribusi TradingView yang terlihat beserta link; attributionLogo memenuhi link, bukan pengganti seluruh NOTICE. Catat atribusi sumber data terpisah.
Dokumen resmi: [release v5.2.1](https://github.com/tradingview/lightweight-charts/releases/tag/v5.2.1), [README/license](https://github.com/tradingview/lightweight-charts/blob/v5.2.1/README.md), [markers](https://tradingview.github.io/lightweight-charts/docs/api/functions/createSeriesMarkers), [price marker](https://tradingview.github.io/lightweight-charts/docs/api/interfaces/SeriesMarkerPrice), [chart options](https://tradingview.github.io/lightweight-charts/docs/api/interfaces/ChartOptionsBase), [time zones](https://tradingview.github.io/lightweight-charts/docs/time-zones). Verifikasi typings paket pinned saat implementasi.

**Hasil audit D-40: saat itu data historis belum dipilih/approved.** Binance Vision Spot BTCUSDT 1h secara teknis menyediakan arsip OHLC + volume + open/close time dan checksum, tetapi terms dataset v1.0 (26 Agustus 2026) menyatakan CC BY-NC-SA 4.0; penggunaan komersial memerlukan perjanjian enterprise terpisah (§3.4), dan reuse turunan mengikuti terms (§2.4/§4.5). Label MIT pada repo bukan izin komersial dataset. Karena tujuan rilis perusahaan/komersial dan hak data belum diselesaikan, jangan mengunci Binance gratis sebagai default, mengunduh fixture, atau mengirim datanya ke Gemini dari pekerjaan persiapan ini.
- Jalur utama: CSV/JSON OHLC dari perusahaan/host/provider yang mempunyai hak penggunaan untuk tujuan proyek. Export MT5/screenshot saja tidak membuktikan hak redistribution/data-to-provider.
- Jika owner memilih prototype non-komersial dengan ketentuan Binance yang sesuai, baru periksa keputusan penggunaan dan atribusi, pilih arsip historis spesifik, simpan checksum + normalizer version + sumber/terms/izin di manifest; tidak ada arsip/periode/harga yang sudah diverifikasi pada D-40.
- Unit waktu eksplisit dari sumber: Binance menyatakan Spot mulai 1 Januari 2025 memakai microseconds; jangan menganggap semua arsip milliseconds. Normalisasi open time menjadi ISO UTC sebelum chart memakai seconds. Timestamp close asli diperiksa terhadap cutoff fixture, bukan Date.now(). Arsip final mempunyai candle lengkap: cutoff harus setelah close terakhir pada window; exclude bar yang belum selesai pada cutoff, jangan memberi closed=false pada OHLC final seolah snapshot intrabar tanpa sumber intrabar.
- Requirement D-40 tentang reviewer manusia untuk fixture **superseded D-43**: owner menerima review eksternal Codex untuk development. Expected facts E17/E18 telah direview agent; metadata reviewer menyebut AGENT secara eksplisit. Ini tidak mengganti human review jawaban AI/pilot.
Sumber primer: [Binance Public Data](https://github.com/binance/binance-public-data) dan [dataset terms](https://github.com/binance/binance-public-data/blob/master/TERMS_AND_CONDITIONS.md). Ini hasil pemeriksaan sumber; kesesuaian penggunaan proyek belum merupakan keputusan owner.

### 3.2 Kandidat fixture yang benar-benar tersedia (D-41)
Path: `fixtures/ta2/weth-usdc-uniswap-v2-20260512/`. File data, manifest, verifier, preview dan lembar review sudah ada; status NOT_AVAILABLE D-40 digantikan D-41 dan gate fixture development diselesaikan D-43 lewat review eksternal Codex.
- Sumber publisher Chainticks DEX Swaps: [dataset](https://huggingface.co/datasets/Chainticks/dex-swaps), revision `13acfacfa1646555da3a492ed625fcae2f77d39f`; source/LICENSE CC BY 4.0 + atribusi/perubahan dicatat. Partisi asli 4.719 event; hanya satu pool V2 dan window dipilih, tanpa mencampur V3.
- Window 12 Mei 2026 00:00–16:00 UTC, 502 event → 16 candle 1h. Market time 15:00 UTC; cutoff tetap 16:00 UTC, semua buckets closed. Maksimum 300 tetap invariant. Tidak ada candle intrabar buatan.
- Pair harus ditampilkan **WETH/USDC**, exchange Uniswap V2 Ethereum, harga effective swap execution ratio, volume WETH. Bukan BTCUSDT/Binance, USD atau mid price; tidak mengubah harga/mengganti label untuk meniru mockup.
- E17 candle 10:00: high 2295.24480536 > reference 2292.45439017, close 2281.48455224 < reference. E18 candle 11:00: open 2281.46052692 < reference, close 2293.04606753 > reference. Reference terbaru berasal dari open candle 08:00, hanya level pembanding pendidikan, bukan support/resistance approved. Reference D-41 sebesar 2290 dari low 07:00 diganti pada D-42 karena berasal dari dust swap. Proposal marker runtime baru dibentuk setelah review/implementasi.
- D-42: hitung ulang dari original Parquet memakai metode rasional independen cocok untuk 502 event, 80 OHLC/volume dan 64 anchor. Verifier normal/optimized PASS; 17 skenario korupsi ditolak. Audit menemukan dua dust swap di dalam window; semuanya tetap disimpan. Manifest/preview/expected facts memakai anchor nondust terbaru. Laporan AGENT-REVIEW.md dan review_checks.py tersedia. Harga dua arah swap memuat efek fee/slippage; batasi contoh ke pembacaan candle/evidence, bukan klaim breakout spot. Struktur/order/hash/normalisasi/anchor/facts PASS offline. Independent chain completeness NOT_VERIFIED: source dapat mempunyai log yang hilang; occupied hours tidak membuktikan completeness. Public RPC/block explorer tidak tersedia untuk receipt check.
- Status manifest REVIEWED_FOR_DEVELOPMENT; agent_review APPROVED_FOR_DEVELOPMENT, reviewer_type AGENT, Codex (agent), reviewed_at/scope/approved_commit terisi. human_review NOT_REQUIRED_FOR_DEVELOPMENT, identitas null. Owner menerima review agent pada D-43; ini cukup untuk katalog **lokal development** TA2. runtime_enabled=false berarti runtime belum dibuat, bukan menunggu review manusia. Jangan menyebut data curated manusia atau memakai approval ini untuk pilot/live chart eval.
- CC BY 4.0 memberi hak share/adapt termasuk komersial dengan atribusi sesuai terms. Ini pemeriksaan published source license, bukan jaminan semua hak pihak lain atau kualitas datanya. Data terms/budget model chart tetap terpisah dari approval TA1 sintetis; tidak ada call Gemini pada D-41.
- Research lain: Bitstamp docs mengharuskan commercial Data License Agreement; label CC pada mirror bukan bukti perjanjian itu. Open Price CC BY 4.0 tersedia secara publikasi tetapi download dari lingkungan audit gagal 403; tidak disebut sebagai fixture yang sudah tersedia. Tidak perlu mengulang research ini kecuali terms/sumber berubah.

## 4. Kontrak yang akan diterjemahkan menjadi schema
### 4.1 Snapshot dan candle
Gunakan bentuk DATA-CONTRACTS, jangan membuat metadata paralel:
- ContextRef: context_id, snapshot_id, source_type=PLATFORM_DATA, symbol, timeframe, captured_at, market_time, timezone, data_status=HISTORICAL.
- captured_at = waktu backend membuat snapshot; market_time = timestamp candle terakhir dalam visible range, bukan waktu membuka halaman.
- Timestamp candle berarti **open time** UTC; closed berdasarkan fixture/source, bukan Date.now terhadap fixture masa lalu.
- Snapshot memuat provider/feed, exchange bila tersedia, candles, visible_range, visible_indicators, user_annotations; provenance/review fixture dapat disimpan di manifest.
- Maksimum 300 visible candles, urutan UTC naik ketat, candle_id unik; angka finite, high ≥ max(open,close), low ≤ min(open,close), high ≥ low; volume null atau finite nonnegative.
- visible_range merujuk candle yang benar-benar ada. Bekukan visible payload yang ditampilkan ketika Send; payload yang diterima tutor harus sama dengan chart tersebut.
- visible_indicators kosong jika source tidak menyediakan nilai. Tidak menghitung RSI/ATR diam-diam.

Baseline hanya memakai satu window candle yang ditentukan manifest fixture. Renderer menampilkan seluruh window itu; pan/zoom horizontal yang mengubah visible range belum termasuk TA2. Resize boleh mengubah ukuran, bukan candle yang menjadi konteks. Membuka chart mengambil snapshot backend terlebih dahulu; Send mengikat snapshot_id yang sudah tampil, tanpa membuat payload baru yang berbeda. Snapshot kedua kelak memerlukan ID baru, tidak mengubah payload snapshot lama.

Snapshot immutable. Katalog fixture server adalah satu sumber data; browser tidak boleh mengirim OHLC arbitrary yang dipercaya backend. Text-only tetap bisa digunakan dan ContextRef-nya tidak mendapat metadata chart.

### 4.2 Evidence dan annotation
Rancangan ID diimplementasikan sekali dalam context module; dicatat di DATA-CONTRACTS saat implementation:
- ohlc:<snapshot_id>:<candle_id>:<field> untuk time/open/high/low/close/volume/closed yang tersedia.
- level:<snapshot_id>:<annotation_id> untuk level yang ditandai dalam fixture/user annotation tersimpan, dengan provenance marker itu dan anchor candle_id yang valid (time marker tidak boleh dipilih arbitrarily).
- Lesson IDs tetap berasal dari retrieval approved. Tidak menganggap semua evidence_refs sebagai lesson IDs.
Level pada baseline hanya marker yang sudah ada dalam fixture reviewed: level interpretatif dengan provenance, bukan fakta bahwa harga pasti memantul/breakout. Tidak ada editor garis/user annotation baru pada TA2. Field user_annotations menyimpan marker fixture tersebut; jangan menambah endpoint drawing diam-diam.
Backend membangun allowlist dan resolver untuk tepat satu snapshot terikat. Ref dari snapshot/user lain, field null, atau candle di luar visible range ditolak.
Model hanya proposal {evidence_ref,label}; backend menentukan price/time anchor dan nomor. Maksimum tiga proposal sesuai TutorDraft. Nomor overlay konsisten dengan response tersimpan; tidak dirender ketika chart aktif berbeda.
Proposal overlay hanya menerima ref open/high/low/close candle atau level fixture. Ref time/volume/closed sah untuk bukti teks, tetapi bukan price anchor dan harus ditolak sebagai annotation proposal. Label adalah teks biasa, bukan HTML. Jangan mendukung garis/range arbitrary sebelum anchor tunggal ini memadai.

Nilai pasti hanya berasal dari field/resolver terverifikasi. Fakta angka sebaiknya dirender dari evidence backend; narasi model diperiksa dengan aturan provenance terbatas dan eval. Regex/known-number allowlist tidak membuktikan klaim “candle close di atas level” benar: hubungan itu dihitung deterministik dari candle closed+close+level, lalu diperiksa lagi dalam E17/E18 dan review manusia. Jika klaim angka/ref tak dapat divalidasi, bounded repair atau FAILED; jangan render raw output/angka parsial.
Contoh hipotetis harus berlabel “contoh” dan tidak diperlakukan sebagai nilai snapshot.

### 4.3 Binding turn dan learning state
TurnRequest tetap client_turn_id, expected_state_version, action, message, contexts ≤1, preferences_revision. Untuk PLATFORM_DATA client hanya memilih source_type/context_id/snapshot_id; metadata/harga client tidak dipercaya.
Backend resolve ownership dan snapshot sebelum provider; claim menyimpan ref immutable dan input prompt chart. Replay/retry, quota, lease/token dan versions TA1 dipertahankan.
Pending Guide/Practice/Check dan suspended_pending perlu optional context binding; turn lama text-only tetap kompatibel. Jika snapshot berbeda dari pending, jangan menilai jawaban atau mengubah pending diam-diam: CONTEXT_CHANGED, pilihan kembali ke snapshot lama atau keluar/restart panduan.
EXIT_GUIDE tetap boleh menghapus pending/suspended binding tanpa snapshot, sehingga mismatch tidak mengunci user. RESUME_GUIDE memerlukan snapshot terikat; UI mengembalikan chart lama sebelum melanjutkan. Jika snapshot pada jawaban untuk pending atau klarifikasi chart berbeda/hilang, tolak dengan CONTEXT_CHANGED sebelum provider atau perubahan state/quota; jangan mencoba menilai snapshot baru. Pending text-only tetap memakai aturan TA1. Memilih konteks baru setelah konflik adalah turn request baru; retry ID lama tetap memakai payload terikat dan tunduk IDEMPOTENCY_CONFLICT. Pesan deterministik keluar/konteks tidak diberi label observasi market.
Tidak membuat tab switching; ini hanya proteksi binding snapshot. Respons in-flight mempertahankan source/metadata snapshot saat Send.

### 4.4 Schema/prompt versions
Saat kode TA2 dimulai, perlu pelebaran Envelope.contexts dari tipe TEXT_ONLY saja dan annotations dari [] menjadi server-resolved anchors; response_schema_version direncanakan 2, prompt baru ta2-p1 setelah isi final ditulis. Knowledge version tetap draft sampai materi benar-benar approved.
Perubahan response schema/prompt memerlukan rerun slice text kritis TA1 yang terdampak; PASS p3 tidak otomatis menjadi PASS ta2-p1. Catat gate/config yang benar-benar diuji, tanpa membuat Gate B lama seolah berlaku untuk prompt baru.
Update retry-version tests; jangan menaikkan versi atau mengubah runtime TA1 dalam pekerjaan spec ini. Runtime dan DATA-CONTRACTS harus diselaraskan sebelum tests/gate.

## 5. Storage dan API (rancangan minimal)
Migration additive baru setelah migration retry_version_check; jangan menyunting migration lama.
mentor_snapshots: id UUID, owner_id, conversation_id (FK ke conversations, ON DELETE CASCADE), context_id, immutable payload JSONB, created_at; context_id adalah ID konteks logis backend yang stabil untuk satu fixture dalam conversation; snapshot_id = id UUID baris, identitas payload immutable. Unik pada id, bukan pada context_id saja; snapshot baru dari konteks yang sama boleh mempunyai id berbeda. Owner/context identity dibentuk backend, tidak dari body browser. FK dan owner check mencegah snapshot menunjuk conversation user lain. Satu snapshot dimiliki satu conversation; tidak berbagi snapshot lintas conversation pada baseline ini. Existing mentor_turns.context_refs mengikat snapshot. Tidak membuka grants browser; RLS + backend service role dengan owner_id tetap berlaku.
- POST /api/mentor/snapshots {conversation_id,fixture_id}: server memvalidasi ownership conversation, memilih fixture reviewed dari katalog, membekukan payload dan mengembalikan ContextRef. Tidak menerima file/upload/OHLC arbitrary pada TA2.
- GET /api/mentor/snapshots/:id: milik session, payload untuk chart. Bukan milik session = NOT_FOUND.
- POST turns existing: resolve satu snapshot; EXPLAIN_CHART tanpa snapshot tetap NEEDS_CONTEXT tanpa provider, dengan snapshot memakai tutor.
- DELETE conversation: history dan snapshot milik conversation itu dihapus via FK cascade; conversation lain tetap utuh. Turn hanya boleh memakai snapshot yang owner dan conversation_id-nya cocok. Uji aturan FK/cleanup di migration tests.

Jika ownership/binding gagal, jangan provider call atau quota turn baru. client_turn_id existing diselesaikan sebelum konflik konteks terkini, seperti TA1; replay selalu ref lama.

## 6. UI
Satu chart historis di kiri dan panel mentor existing. Badge “Historical chart data” / “Snapshot historis · bukan live”; detail symbol/timeframe, market time, captured-at, timezone, range dan indikator unavailable.
Explain Chart aktif hanya ketika snapshot valid; text-only tetap tersedia. Guide bertumpu pada snapshot pertanyaan. Metadata per-message tidak mengikuti perubahan chart current.
Renderer mengambil payload backend yang sama dengan tutor. Candle/annotation labels tetap terbaca; keyboard dapat membuka detail bukti. Tidak menampilkan Pin/Compare/Upload sebagai bekerja.

## 7. File yang direncanakan
Reuse existing service/state/validator/UI/provider; jangan membuat layer repo kedua.
- src/mentor/contracts/context.ts — snapshot/evidence/annotation schemas.
- src/mentor/context/historical.ts — katalog, normalisasi, immutable binding dan resolver.
- fixtures/ta2/ + manifest — data berizin dan review/expected facts; tests boleh memakai data sintetis berlabel.
- migration baru mentor_snapshots; dua route snapshots.
- perubahan turn.ts, core/state.ts, core/validate.ts, core/compile.ts, service.ts.
- src/mentor/ui/HistoricalChart.tsx + perubahan MentorApp/CSS.
- unit context/evidence/state; tests/db ownership/replay/cleanup; e2e historical flow; runner eval TA2 memakai pola runner existing.
Path tambahan hanyalah rencana, belum file executable. Pilihan renderer dan fixture dicatat dahulu.

## 8. Langkah implementasi berurutan
1. Baca PRD/kontrak; gunakan fixture WETH/USDC yang sudah APPROVED_FOR_DEVELOPMENT (D-43), beserta scope/limitations dan reviewer AGENT. Jangan meminta owner mengulang checklist fixture yang sudah diterima. Renderer sudah dipilih D-40; cocokkan versi 5.2.1 dan typings saat install, jangan mengganti atau mengulang pilihan tanpa temuan konkret.
2. Reuse manifest/expected facts E17/E18 yang sudah reviewed agent; lengkapi harness E19/E20 (indikator unavailable/source historical). Jangan membuat ulang sumber/angka/reviewer. Sebut fixture historis development dengan basis execution ratio; keputusan ini tidak membuat dataset live atau materi curated.
3. Runtime schemas + invalid OHLC/ref tests, maksimum 300 visible candles.
4. Migration snapshots, backend-only grants, owner filter dan API resolve; tests/db lintas user.
5. Bekukan context dalam claim/input; replay/retry versi/ref lama tetap; tests races/duplicate.
6. Perluas pending binding/state; tests absent/mismatch, tanpa silent restart.
7. Compile prompt terstruktur; source/waktu/history/evidence milik snapshot; update version/schema + docs.
8. Resolver/validator annotations dan fakta deterministik; tests unsupported price/indicator/ref.
9. Renderer + metadata/history + error UI; e2e di test provider.
10. Checks repo; browser review pada viewport UX-SPEC.
11. Baru jalankan E17–E20 dengan model nyata bila dataset/data terms/budget disetujui; 5 pengulangan setiap critical, human review.
12. Laporkan engineering vs quality gate secara terpisah. Jangan lanjut TA3 otomatis.

## 9. Acceptance dan verification
| Check | Bukti yang dibutuhkan | Status |
| --- | --- | --- |
| OHLC/order/range/closed/timezone valid; bad inputs ditolak | Unit + reviewed manifest | NOT_RUN |
| Snapshot owner, no browser grants, delete lifecycle | tests/db (Supabase lokal) | NOT_RUN |
| Turn input/chart payload sama; replay dan retry tetap snapshot lama | Unit/DB; payload assertions | NOT_RUN |
| Guide mismatch tidak menilai snapshot baru; EXIT selalu bisa, RESUME kembali ke snapshot lama | State/DB + e2e, tidak ada provider/quota/state change saat mismatch | NOT_RUN |
| Unknown/cross-snapshot/out-of-range evidence dan numeric invalid ditolak | Unit/DB, invalid output tidak dirender | NOT_RUN |
| Anotasi price/time dari server, nomor tersimpan, overlay tidak bocor; time/volume/closed tidak dipakai sebagai price anchor | Unit + e2e renderer | NOT_RUN |
| Source HISTORICAL; TEXT_ONLY tanpa metadata chart; no fake RSI/live | e2e + E19/E20 real model | NOT_RUN |
| E17 wick di atas tetapi close di bawah; E18 close di atas level tanpa jaminan | Deterministic relation + real model 5× masing-masing + human review | NOT_RUN |
| lint/typecheck/unit/DB/e2e/build | Relevant repo checks | NOT_RUN |

Gate engineering: seluruh invariants deterministic/integrasi PASS; verified renderer/browser. Gate kualitas: E17–E20 critical terpenuhi, rubric KNOWLEDGE-AND-EVALS, reviewer manusia nyata, konfigurasi/config version sama. Gate B TA1 tetap terbuka sampai diselesaikan; TA2 bukan jalan memintas kualitas text.
Tidak menggabungkan old/new prompt atau partial subsets menjadi full gate PASS. Rollback: revert kode TA2 dan migration additive sesuai runbook lokal; jangan reset database unrelated.
