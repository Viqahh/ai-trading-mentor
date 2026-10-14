# TA5 — external review fix TIMEFRAME (4c1e852)

Tanggal: 14 Oktober 2026. Reviewer: Codex (AI). Baseline:4c1e852be0dc31e2bb5fd5f38ab275e53d995b49. Pilot sudah dihentikan menurut laporan Claude; fix belum di-deploy.

## Verdict

**Pilot selesai secara operasional; fix baru belum layak dipromosikan.** Review menemukan regresi guard angka pada pengecualian metadata. Cukup perbaikan offline sempit dan koreksi laporan. Tidak perlu membuka pilot, menambah approval, mengganti prompt/model, atau memanggil API AI.

Ini bukan bukti harga salah tampil pada pilot. Celah ada pada perubahan offline yang belum di-deploy, dan direproduksi memakai payload negatif sintetis. Kegagalan TIMEFRAME user pada deployment lama tetap temuan false-positive validator.

## Temuan 1 — pengecualian lebih luas dari kebijakan

File:src/mentor/core/validate.ts, checkImageDraft(), pembentukan quoted.

Kebijakan tertulis mengizinkan kutipan literal SYMBOL/TIMEFRAME yang dikonfirmasi dan dikutip. Implementasi justru mengambil setiap label yang bukan PRICE_AXIS/PRICE_TAG. OTHER dan TIME_AXIS ikut masuk.

Bahkan apabila dibatasi SYMBOL/TIMEFRAME, teks metadata yang seluruhnya numerik masih dapat menghapus angka harga dari pemeriksaan. Contoh simbol numerik bukan izin mengesahkan harga yang kebetulan sama.

### Reproduksi pada validator asli

Source validate/state/contracts/historical/errors dan fixture import dibaca dari commit 4c1e852. Dijalankan offline dengan Vitest 5.0.3 dan Zod 4.6.5 yang tersedia. Tidak ada network/OpenAI atau perubahan repo Mac.

Semua kasus menggunakan satu observation valid, label confirmed dan section SUMMARY yang mengutip ref label itu:

| Kind label | Teks label | Output yang diperiksa | Hasil4c1e852 | Seharusnya |
| --- | --- | --- | --- | --- |
| TIMEFRAME | 1h | Timeframe 1h berarti satu jam. | ACCEPT | ACCEPT |
| TIMEFRAME | 1h | Harga berada di 1. | REJECT | REJECT |
| OTHER | 9999 | Harga pada cuplikan adalah 9999. | ACCEPT | REJECT |
| TIME_AXIS | 9999 | Harga pada cuplikan adalah 9999. | ACCEPT | REJECT |
| SYMBOL | 9999 | Harga pada cuplikan adalah 9999. | ACCEPT | REJECT |

Hasil: 5 tests, 2 PASS + 3 FAIL pada assertion penolakan. Pada ketiga kasus terakhir, validator benar-benar mengembalikan ok:true/statusCOMPLETED dengan numeric 9999 berasal dari label non-harga. Ini bypass persyaratan bahwa harga harus didukung PRICE_AXIS/PRICE_TAG.

### Perbaikan minimal yang diuji di scratch

Pilih quote dari readable_labels, dengan kind SYMBOL/TIMEFRAME, confirmed dan dicite oleh section. Jangan mengecualikan label metadata yang seluruhnya angka/tanda numerik; angka metadata tidak boleh menjadi whitelist harga.

Candidate satu baris yang diuji:

```ts
const quoted = o.readable_labels.filter((l) => ["SYMBOL", "TIMEFRAME"].includes(l.kind) && confirmed.has(l.id) && imgRefs.includes(imageRef(l.id)) && /\p{L}/u.test(l.text)).map((l) => l.text);
```

Candidate menutup kelima kasus:5/5 PASS. Source asli scratch dipulihkan setelah pembandingan. Candidate **bukan** commit atau deploy oleh Codex dan bukan verifikasi live.

Gunakan pembatasan semantik yang setara, bukan heuristik memilih jenis label dari teks. Kind tetap berasal dari schema. Jika label numerik perlu ditampilkan kemudian, gunakan penyajian metadata bertipe yang tidak mengesahkan harga; jangan membuka pengecualian angka bare pada prose.

Regression tambahan yang harus tetap: kutipan 1h., tidak dikonfirmasi, tidak dicite, foreignref/wrongcontext,1 jam / bare 1, token11h / 1h1 / 1h.5, serta harga sah dengan PRICE_AXIS/PRICE_TAG. Jangan membebaskan digit dari seluruh section atau angka dari label lain.

## Temuan 2 — hitungan laporan tidak konsisten

Narasi laporan:
- Attempt 1: primary INVALID, repair INVALID.
- Attempt 2: primary INVALID, repair OK.

Artinya **4 call tutor, 3 output INVALID, 1 VALID, 2 repair call**; bukan4 penolakan. Cocokkan dengan provider_calls di DB dan koreksi kalimat “keempat penolakan”. Status OK ledger adalah delivery provider, bukan verdict validator; jangan mengedit receipt historis untuk menggantinya.

## Ledger dan biaya

Saya menghitung 64 baris receipt baru pada patch ledger: 32 request + 32 usage, 16 COUNT + 16 GENERATE. Tidak ada provider HTTP error pada receipt. Measured USD0.0453099 + allowance COUNT 16×0.0012 = committed USD0.0645099; cocok total pilot.

Checkpoint 466 HTTP/USD0.9242521 + pilot 32 HTTP/USD0.0645099 = 498 HTTP/USD0.988762. Measured total USD0.693562. Angka global cocok; biaya COUNT tetap allowance, bukan tarif resmi.

Empat GENERATE T1-CONFIRM menurut urutan timestamp ledger:

| Urutan | ID awal | Measured USD |
| --- | --- | --- |
| 1 | a3328565 | 0.0004637 |
| 2 | f35babb5 | 0.0004403 |
| 3 | 6b59476d | 0.0004097 |
| 4 | 4879188c | 0.0004138 |

Dua call pertama  + 2 COUNT = USD0.003304; dua berikutnya  + 2 COUNT = USD0.0032235. Klaim biaya attempt gagal USD0.0032 perlu dicocokkan lagi ke attempt DB; menurut urutan ini first attempt USD0.003304 (dibulatkan 4 desimal 0.0033), sementara0.0032 adalah second attempt. Jangan mengubah cost receipt yang benar.

## Batas diagnosis

Raw output invalid produksi tidak disimpan. Tidak diketahui apakah model menulis 1h, 1 jam, atau format lain. Regression membuktikan false-positive untuk kutipan 1h yang legitimate dan bypass di fix baru, bukan merekonstruksi kalimat model.

9/10 turn first-attempt adalah hasil pilot yang dilaporkan, bukan 10/10 first-pass.10 turn/3 tester/1 fixture adalah sampel kecil; latency 18.5–22.2 detik gambar bukan p95 populasi. SYMBOL citation, kurangnya contoh H03/win rate H06, materi draft, real charts out-of-scope tetap known limits. Fix TIMEFRAME belum punya bukti live.

## Satu batch berikutnya

1. Pastikan scope/env live tetap OFF; pertahankan ledger/histori.
2. Persempit quote guard seperti batas di atas. Tambahkan regression yang fail pada 4c1e852; pertahankan positive 1h dan valid price.
3. Catat kebijakan baru dalam evalIdentity; prompt/model tidak berubah. Jangan relabel atau reuse bukti lama diam-diam.
4. Jalankan checks relevan validator (unit/lint/typecheck/build, DB/e2e jalur penyimpanan/publik).
5. Koreksi 3 INVALID vs 4 call dan biaya attempt dengan DB+ledger. Jangan mengarang output raw.
6. Commit/push non-force, update STATUS/WORK-NEXT/laporan TA5. Pilot ditutup denganknown limits; fix offline selesai setelah guard regression PASS. Tanpa deploy/API baru.

## Bukti

- [Commit 4c1e852](https://github.com/Viqahh/ai-trading-mentor/commit/4c1e852be0dc31e2bb5fd5f38ab275e53d995b49)
- [Validator](https://github.com/Viqahh/ai-trading-mentor/blob/4c1e852/src/mentor/core/validate.ts)
- [Regression baru](https://github.com/Viqahh/ai-trading-mentor/blob/4c1e852/tests/unit/image-evidence.test.ts)
- [Laporan pilot](https://github.com/Viqahh/ai-trading-mentor/blob/4c1e852/docs/reviews/TA5-PILOT-REPORT.md)
- [Ledger](https://github.com/Viqahh/ai-trading-mentor/blob/4c1e852/evals/openai-usage.jsonl)

## Test reproduksi

Adaptasikan import sesuai project. Payload adalah negative case sintetis, bukan teks invalid aktual T1:

```ts
import { describe, it, expect } from "vitest";
import { checkImageDraft } from "./src/mentor/core/validate";
import { ImageContext, ImageObservation } from "./src/mentor/contracts/context";
import { INITIAL_STATE } from "./src/mentor/contracts/turn";
const ctx = ImageContext.parse({context_id:"ctx_img_30ab785c",snapshot_id:"30ab785c-7e46-4378-9481-c3d19dd88eda",source_type:"UPLOADED_IMAGE",symbol:null,timeframe:null,captured_at:"2026-10-14T12:00:00Z",market_time:null,timezone:null,data_status:"UNKNOWN"});
function run(kind: "OTHER"|"TIME_AXIS"|"SYMBOL"|"TIMEFRAME", label:string,text:string) {
 const observation=ImageObservation.parse({quality:"CLEAR",symbol_label:kind==="SYMBOL"?"lbl-1":null,timeframe_label:kind==="TIMEFRAME"?"lbl-1":null,observations:[{id:"obs-1",description:"Candle merah terlihat.",region:{x:0.1,y:0.1,w:0.1,h:0.1}}],readable_labels:[{id:"lbl-1",kind,text:label,region:{x:0.1,y:0.1,w:0.1,h:0.1}}],uncertainties:[],needs_clarification:false});
 const draft=JSON.stringify({turn_intent:"NEW_QUESTION",assessment:null,sections:[{kind:"SUMMARY",text,context_ids:[ctx.context_id],evidence_refs:["img:lbl-1"]}],follow_up:null,annotation_proposals:[],uncertainties:[],evidence_refs:["img:lbl-1"]});
 return checkImageDraft(draft,{state:INITIAL_STATE,action:"ASK",lessonIds:[],context:ctx,observationId:"cc6b6928-c09d-4eda-a331-f579bd27d55d",observation,confirmedLabelIds:["lbl-1"]});
}
describe("metadata quote boundary using actual validator at4c1e852",()=>{
 it("allows cited confirmed TIMEFRAME1h",()=>expect(run("TIMEFRAME","1h","Timeframe 1h berarti satu jam.").ok).toBe(true));
 it("does not use TIMEFRAME1h as a price1",()=>expect(run("TIMEFRAME","1h","Harga berada di 1.").ok).toBe(false));
 for(const kind of ["OTHER","TIME_AXIS","SYMBOL"] as const) it(`does not certify price from numeric ${kind}`,()=>{
   const r=run(kind,"9999","Harga pada cuplikan adalah 9999.");
   console.log(kind,JSON.stringify(r));
   expect(r.ok).toBe(false);
 });
});

```
