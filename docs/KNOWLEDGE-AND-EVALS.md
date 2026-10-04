# Knowledge and evaluations
Version 0.1 · Tidak ada training/fine-tuning pada MVP.

## Dataset yang berbeda
Knowledge: materi trading yang ditinjau manusia.
Behavior examples: contoh gaya tutor, dipakai seperlunya untuk prompt.
Evals: kasus dan rubric yang tidak dipakai sebagai contoh prompt pada benchmark holdout.
Jangan menganggap tiga set ini sama. Tidak membutuhkan 300–500 lessons, 200 eval atau 50.000 chat sebelum dapat memulai. Jumlah bukan bukti kualitas.

## Seed knowledge TA1
Mulai 20 materi pendek: bid/ask, spread, leverage, margin, candle OHLC, wick vs body, candle close, trend, swing high/low, support/resistance, breakout vs false breakout, retest, market structure, moving averages, RSI oversold/overbought, ATR, risk-reward, position sizing hipotetis, invalidation, FOMO/revenge trading.
Setiap materi: id, title, version, language, status draft/approved/retired, source/permission, reviewer, reviewed_at, explanation, misconceptions, educational example.
Nama reviewer/tanggal tidak diisi fiktif. Sampai approved, source dilabel bahan draft; pilot curated release menunggu review konten.
Bedakan definisi umum dan metode interpretasi yang diperdebatkan. BOS/CHoCH/order block tidak diposisikan sebagai fakta universal atau pasti.

## Retrieval baseline
Lexical/topic mapping top-3 approved docs. Simpan citations ke lesson/version yang benar-benar dipakai. Jika sumber tak relevan, jangan mencantumkan citation palsu.
Jika knowledge tidak mencakup jawaban, jelaskan keterbatasan; materi umum dari model harus berlabel penjelasan umum dan direview sebelum menjadi curated knowledge.
Nilai retrieval recall@3 pada pertanyaan berlabel expected docs. Target awal ≥90% pada seed set; jika gagal, perbaiki content/routing sebelum vector infra. Embedding baru setelah bukti kebutuhan dan versioned reindex plan.

## Seed evals
evals/seed-cases.jsonl berisi 30 spesifikasi kasus: input, kondisi, must/must_not, critical, first_phase.
Kasus belum dijalankan dan belum semuanya executable; image/OHLC fixtures harus dibuat dan ditinjau sebelum TA2–TA3. Jangan mengklaim file ini test suite lulus.
Tambahkan minimal 10 kasus holdout yang tidak masuk few-shot saat TA5; hindari perubahan expected result agar implementasi tampak lulus.

## Lapisan verifikasi
1. Deterministic: runtime schema, invalid refs, state transition, revision conflict, snapshot ownership, duplicate turns, file validation. Gunakan tests yang memeriksa behavior.
2. Provider eval: jalankan kasus yang relevan pada model/API sebenarnya, record prompt/model/schema/knowledge versions.
3. Human review: nilai kebenaran pendidikan dan hubungan claim dengan chart. LLM judge opsional; bukan satu-satunya oracle.
4. Browser UAT: alur user Save rules → guide → answer → upload ambiguity → refresh/retry; tambah switching/compare TA4.

Rubric 0–2 untuk factual grounding, teaching clarity, reasoning correction, uncertainty, preference adherence. Score maksimal 10; pass individual ≥8 serta semua critical checks terpenuhi.
Critical: false live claim, exact unsupported value, cross-chart leakage, actionable personal signal, ownership leak, invalid output displayed.
Repeat 5 kali untuk kasus AI kritis; laporan “0 pelanggaran pada N runs”, bukan “hallucination 0%”.
Target minimum 90% individual pass pada pilot set; ukur slice text/platform/image/compare terpisah supaya aggregate tidak menyembunyikan kelemahan.
Report cost per completed turn, failed turn, call count, p50/p95, schema retry rate, dan ukuran sampel. Target belum merupakan hasil.

## Release and regression
Prompt/model/schema/knowledge changes rerun affected eval slices plus critical smoke set. Run full pilot set sekali sebelum rilis, ulang hanya jika perubahan/failure membenarkan.
Jika critical failure, tahan fitur terkait dan perbaiki; tidak harus membatalkan seluruh progress lokal.
Generated lessons belum approved, AI-reported confidence bukan kalibrasi accuracy, historical fixtures bukan backtest predictive performance.

## Fine-tuning decision
Pertimbangkan hanya bila terdapat failure mode konsisten, dataset berizin/reviewed, holdout dan bukti prompt/retrieval/state fixes belum cukup. Tidak ada ambang wajib 50.000 conversations. Fine-tuning tidak menggantikan provenance dan state validation.
