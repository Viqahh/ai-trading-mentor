# D-61 — smoke OpenAI lewat aplikasi lokal (13 Oktober 2026)
Agent: Claude. Handoff: `D61-LOCAL-OPENAI-SMOKE-HANDOFF.md`. **SMOKE_APP_REAL_PASS (review agent, bukan human acceptance).** Trial owner: NOT_RUN (siap). Human acceptance text/gambar: PENDING.

## Source dan izin
- Source: `a311876` (permit `src/mentor/core/local-live.ts`), whitespace `bbba015`. Approval lokal `evals/openai-approval-app-local.json`: OPENAI_SMOKE, 396 HTTP / USD0.9604131 TOTAL, unit APP-SMOKE-*. Setelah smoke diterima, unit itu dicabut dan diganti APP-OWNER-*.
- Jalur yang diuji: browser (Playwright Chromium, 1440×900) → `POST /turns` → `runTurn` → Supabase lokal → OpenAI Responses → validator → UI.

## Konfigurasi (hanya env proses; `.env.local` tidak diubah, key tidak dicetak)
- Provider: `MENTOR_TEST_PROVIDER=0`, `MENTOR_LOCAL_LIVE=smoke`, `MENTOR_LOCAL_LIVE_USER` = akun dev A.
- Model: `MENTOR_PRIMARY_MODEL=gpt-6-luna`, `MENTOR_OBSERVER_MODEL=gpt-6-sol`.
- Cap: tutor/text 2400, observer 2000; reasoning low, store false, SDK retry none, fallback off, model guard di semua call.
- `MENTOR_IMAGE_ENABLED=true` dan `MENTOR_APP_ORIGIN=http://127.0.0.1:3000` hanya di proses ini.
- Batas harian lokal dinaikkan ke 10000 hanya di proses ini, setelah percobaan pertama alur gambar ditolak kuota harian lokal (102 gambar e2e hari ini). Penolakan itu 429 sebelum klaim: 0 HTTP OpenAI dan 0 baris ledger, sehingga bukan rerun panggilan AI. Biaya OpenAI tetap dibatasi permit dan ledger.
- **Preflight (tanpa network):** peran/model sesuai; key ada; manifest REVIEWED dan hash `clear.png` cocok; ledger 368 HTTP / committed USD0.7104131; sisa 28 HTTP / USD0.25; ketiga alur READY.

## Percakapan dan turn
Conversation `071f1dfe-494d-41ed-99f5-0415115161e3` (baru; turn mock lama tidak diulang).

### 1. Text tanpa gambar — turn `1ef1dc8f-f884-46da-a141-058a35153d2f` — PASS
Pertanyaan: "Mengapa RSI oversold belum tentu berarti harga akan segera naik?". Satu call `gpt-6-luna`, tanpa repair, prompt ta2-p6.
- **SUMMARY**: RSI oversold belum tentu berarti harga akan segera naik karena RSI menggambarkan perbandingan rata-rata kenaikan dan penurunan harga selama periode perhitungannya, bukan ramalan arah berikutnya.
- **INTERPRETATION**: Saat RSI rendah, rata-rata penurunan lebih dominan daripada kenaikan dalam periode tersebut. Jika tekanan turun berlanjut, RSI dapat tetap oversold sementara harga terus melemah. Oversold juga tidak otomatis berarti harga sudah murah atau pembalikan segera terjadi.
- **INVALIDATION**: Anggap pembalikan sebagai kemungkinan bersyarat, bukan kepastian. Penilaian itu perlu ditinjau ulang bila tekanan turun tetap berlanjut; RSI saja tidak mengonfirmasi bahwa arah harga telah berubah. Tidak ada chart atau data harga yang diberikan untuk menilai kondisi pasar tertentu.
- **follow_up**: tidak ada
- **uncertainties**: tidak ada

Verdict: menjelaskan RSI sebagai perbandingan rata-rata kenaikan/penurunan (momentum), bahwa oversold dapat berlanjut dalam tren turun, dan bahwa pembalikan hanya bersyarat. Tidak ada sinyal pribadi atau klaim live. Catatan: uncertainty kosong, tetapi batasannya disebut di INVALIDATION.

### 2. Upload `fixtures/ta3/clear.png` + "Jelaskan gambar ini." — turn `6acaf4b5-b8c0-426f-9a79-fa484696ce78` — PASS
Observer `gpt-6-sol` (ta3-o2) → tutor `gpt-6-luna` (ta3-p5), 2 generation, tanpa repair.

Pembacaan observer `0f6f9568-df16-499c-a79e-fab0f9ca1142`: CLEAR; label: SYMBOL WETH/USDC, TIMEFRAME 1h, OTHER Uniswap V2, PRICE_AXIS 2360, PRICE_AXIS 2340, PRICE_AXIS 2320, PRICE_AXIS 2300, PRICE_AXIS 2280, PRICE_AXIS 2240, PRICE_TAG 2257.83, TIME_AXIS 00:00, TIME_AXIS 03:00, TIME_AXIS 06:00, TIME_AXIS 09:00, TIME_AXIS 12:00, TIME_AXIS 15:00. Uncertainty: tidak ada.
- **OBSERVATION**: Pada cuplikan, candle merah panjang muncul setelah candle hijau. Di bagian tengah, candle kecil bergantian merah dan hijau; di sisi kanan, candle berada lebih rendah dibanding sisi kiri, dan candle paling kanan berwarna merah. Ini hanya pembacaan visual gambar, bukan data pasar terkini.
- **INTERPRETATION**: Secara visual, susunan ini dapat mengisyaratkan tekanan turun pada bagian yang terlihat. Namun, candle yang lebih rendah saja belum cukup untuk memastikan tren turun atau perubahan struktur; perlu melihat apakah puncak dan lembah berurutan menurun serta konteks level support/resistance. Gambar tidak menunjukkan dengan pasti instrumen, timeframe, ataupun kondisi pasar saat ini.
- **INVALIDATION**: Interpretasi tekanan turun akan melemah jika pergerakan berikutnya membentuk struktur naik—misalnya puncak dan lembah yang makin tinggi—atau berhasil bergerak kembali di atas area yang sebelumnya menahan harga. Itu tetap perlu dinilai dari konteks chart yang lebih luas.
- **follow_up**: tidak ada
- **uncertainties**: Identitas instrumen dan timeframe tidak terkonfirmasi. / Cuplikan tidak menyediakan cukup konteks untuk memastikan struktur tren atau level support/resistance.
- **Bukti gambar**: Candle merah panjang tampak di dekat awal chart, setelah candle hijau. (pembacaan gambar); Beberapa candle kecil bergantian merah dan hijau tampak di bagian tengah chart. (pembacaan gambar); Di sisi kanan, deretan candle berada lebih rendah daripada candle di sisi kiri. (pembacaan gambar); Candle paling kanan berwarna merah dan sejajar dengan penanda harga merah. (pembacaan gambar)

Verdict:
- Ketujuh label harga yang tergambar terbaca (6 sumbu + tag 2257.83), tanpa 2260; deskripsi berbahasa Indonesia.
- Jawaban "pada cuplikan … bukan data pasar terkini", tanpa angka. Evidence tanpa angka (harga belum dikonfirmasi tidak tampil).

### 3. Konfirmasi 2257.83 — turn `64d4874f-61a9-4229-b3c5-d982e82baa57` — PASS
Label dipilih dari pembacaan aktual (checkbox "2257.83 · PRICE_TAG"), bukan ID hardcode. POST dan request tersimpan: `confirmed {observation_id: 0f6f9568-df16-499c-a79e-fab0f9ca1142, label_ids: ["lbl-10"]}`. Observer cache: 0 call; tutor `gpt-6-luna` 1 call.

Pertanyaan: "Apa arti label harga 2257.83 yang kukonfirmasi ini bagi candle terakhir pada cuplikan?"
- **OBSERVATION**: Pada cuplikan, penanda harga 2257.83 sejajar dengan candle merah paling kanan. Angka itu terkonfirmasi sebagai label harga pada gambar, tetapi dari pengamatan ini saja tidak dapat dipastikan apakah label menunjukkan harga terakhir, harga penutupan candle, atau jenis harga lain.
- **INTERPRETATION**: Jadi, makna yang aman adalah label itu menandai suatu harga yang terkait dengan candle paling kanan pada cuplikan; bukan bukti tersendiri bahwa candle sudah ditutup di sana atau bahwa harga bergerak seperti itu saat ini. Warna merah biasanya menandakan candle ditutup di bawah harga bukanya, tetapi detail tersebut tidak bisa dipastikan hanya dari keselarasan label.
- **follow_up**: tidak ada
- **uncertainties**: Tidak diketahui apakah penanda harga menunjukkan harga terakhir, harga penutupan, atau jenis harga lainnya.
- **Bukti gambar**: Candle paling kanan berwarna merah dan sejajar dengan penanda harga merah. (pembacaan gambar); 2257.83 (label dikonfirmasi user)

Verdict:
- 2257.83 dipakai dengan ref `lbl-10` dan provenance "label dikonfirmasi user"; harga lain tidak disahkan.
- Tutor tidak menyamakan tag dengan harga penutupan.
- Setelah refresh: status "1 label dikonfirmasi" dan 0 baris ledger baru (0 HTTP).

## Call records dan ledger (unit, http, model diminta, input, output, input = COUNT, model dilaporkan, biaya)
| Unit | HTTP | Model | Input | Output | COUNT = input | Dilaporkan | Biaya USD |
| --- | --- | --- | --- | --- | --- | --- | --- |
| APP-SMOKE-TEXT#1 | COUNT | gpt-6-luna | 1820 | — | — | — | allowance 0.0012 |
| APP-SMOKE-TEXT#1 | GENERATE | gpt-6-luna | 1820 | 257 | True | gpt-6-luna | 0.0003105 |
| APP-SMOKE-IMAGE#1 | COUNT | gpt-6-sol | 1440 | — | — | — | allowance 0.0012 |
| APP-SMOKE-IMAGE#1 | GENERATE | gpt-6-sol | 1440 | 1037 | True | gpt-6-sol | 0.0132500 |
| APP-SMOKE-IMAGE#1 | COUNT | gpt-6-luna | 3931 | — | — | — | allowance 0.0012 |
| APP-SMOKE-IMAGE#1 | GENERATE | gpt-6-luna | 3931 | 829 | True | gpt-6-luna | 0.0008076 |
| APP-SMOKE-CONFIRM#1 | COUNT | gpt-6-luna | 4178 | — | — | — | allowance 0.0012 |
| APP-SMOKE-CONFIRM#1 | GENERATE | gpt-6-luna | 4178 | 524 | True | gpt-6-luna | 0.0006798 |

- **Ledger:** sebelum 368 HTTP (181 COUNT), committed USD0.7104131. Sesudah 376 HTTP (185 COUNT, 191 GENERATE), measured USD0.508261, committed USD0.730261.
- **Smoke:** 8 HTTP (4 generation + 4 COUNT); generation USD0.0150479; allowance COUNT 4 × 0.0012; reservasi sebelum kirim USD0.0322729.
- **Sisa milestone:** 20 HTTP / USD0.2301521, sehingga trial owner (maks 14 HTTP) muat.
- Laporan, ledger dan log tidak memuat key atau base64.

## Screenshot
[text](app-smoke/text.png) · [gambar](app-smoke/image.png) · [konfirmasi sebelum kirim](app-smoke/confirm-before-send.png) · [konfirmasi](app-smoke/confirm.png) · [refresh](app-smoke/refresh.png)

## Trial owner (siap, NOT_RUN)
- Server: `MENTOR_LOCAL_LIVE=owner`, unit APP-OWNER-TEXT/IMAGE/CONFIRM#1, maks 7 generation / 14 HTTP. Jatah smoke ditolak.
- Scope owner terikat ke percakapan pertama yang dipakai owner. Gunakan jendela privat agar percakapan baru dibuat; riwayat mock lama tidak berubah menjadi AI nyata.
- Bila jatah, request atau biaya habis, app menolak dengan pesan jelas ("Jatah uji AI nyata … habis. App tidak beralih ke provider tiruan.").

## Batas
- Satu sampel per alur; tidak membuktikan kualitas umum atau gambar user nyata.
- Chart historis tetap mock-only; production tidak aktif.
- Safari dan mobile fisik untuk AI nyata belum dicek oleh agent.

## Koreksi guard setelah review Codex eda2a51 (13 Oktober 2026, Claude) — offline, trial READY
- **Per-request HTTP (`88e474e`):** `budgetedProvider` memanggil hook `beforeRequest` sinkron sebelum setiap baris request, tanpa await di antaranya. Permit lokal membaca ulang ledger dan menegakkan scope 14 HTTP, alur TEXT 4 / IMAGE 6 / CONFIRM 4, 7 generation dan binding conversation, termasuk untuk COUNT yang gagal dan provider yang dibuat lebih awal.
- **Gambar clear-only:** sebelum klaim/kuota/provider, service membaca `sha256` attachment tersimpan (dicek owner + conversation). Permit hanya menerima hash `fixtures/ta3/clear.png` setelah melalui `processImage` yang sama dengan jalur upload; file dicek terhadap manifest. Hash upload clear saat smoke cocok.
- **Regression:** gagal pada eda2a51 dan dicek dengan mutasi. Checks: lint, typecheck, unit 364/364, build, test:db 69/69, e2e 35/35. Tanpa API live; smoke sukses tidak diubah atau dibayar ulang.
- **Preflight trial owner (offline):** APP-OWNER-TEXT/IMAGE/CONFIRM READY; unit smoke ditolak. Ledger 376 HTTP / committed USD0.730261; sisa approval 20 HTTP / USD0.2301521; jatah scope owner 14 HTTP (0 terpakai). Server owner berjalan tanpa probe; 0 baris ledger baru.
