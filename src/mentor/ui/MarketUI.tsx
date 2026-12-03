"use client";
import { useEffect, useState } from "react";
import type { Analysis, Activity } from "../market/analysis";
import type { MarketPayload } from "../market/chat";

// D-99 market views. Every number is the server's (envelope.market or /api/mentor/market); nothing here computes a level.
const WATCH = ["XAU/USD", "XAG/USD", "EUR/USD", "GBP/USD", "USD/JPY", "BTC/USDT", "ETH/USDT"];
const STATUS: Record<string, string> = { FRESH: "Baru", DELAYED: "Tertunda", STALE: "Stale", CLOSED: "Market tutup", UNSUPPORTED: "Tidak didukung",
  ERROR: "Provider gagal", LIMITED: "Batas provider", DISABLED: "Dimatikan" };
const PRICE: Record<string, string> = { LAST_TRADE: "harga transaksi terakhir", PROVIDER_LAST: "harga terakhir agregat provider · bukan bid/ask" };
const TFL: Record<string, string> = { M15: "15 menit", H1: "1 jam", H4: "4 jam", D1: "Harian" }; // plain labels; the code is a hint
const TFS = ["M15", "H1", "H4", "D1"] as const;
const utc = (t: string | null | undefined) => (t ? `${t.slice(0, 16).replace("T", " ")} UTC` : "–");
const n = (x: number | null | undefined, d: number) => (x === null || x === undefined ? "–" : x.toFixed(d));

export function MarketCard({ a }: { a: Analysis }) {
  // Local clock only (no provider or API call): the expiry label follows time while the card stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(id); }, []);
  const s = a.scenario, d = a.digits, expired = Boolean(s.valid_until && s.side !== "WAIT" && Date.parse(s.valid_until) <= now);
  return (
    <div className="market-card" aria-label={`Market ${a.instrument} ${a.timeframe}`}>
      <div className="meta">
        <strong>{a.instrument} · {TFL[a.timeframe] ?? a.timeframe}</strong> <span className="small muted">{a.timeframe}</span>
        <span className={`chip small${a.status === "FRESH" ? "" : " warn"}`}>{STATUS[a.status] ?? a.status}</span>
        {a.mock && <span className="chip small warn">DEMO · data tiruan</span>}
        {a.replay && <span className="chip small warn">REPLAY · rekaman {utc(a.replay)}, bukan harga saat ini</span>}
      </div>
      <p className="small muted">{a.venue} · {a.currency}{a.status !== "FRESH" ? ` · ${a.status_reason}` : ""}</p>
      {/* Price data and a scenario are separate answers: a valid price can be shown while the scenario stays WAIT. */}
      <p className="small"><strong>Data harga:</strong> {a.quote ? "tersedia" : "tidak tersedia"} · <strong>Skenario:</strong> {s.side === "WAIT" ? "belum memenuhi syarat (WAIT)" : `tersedia (${s.side})`}</p>
      {a.quote && <p className="market-price">{n(a.quote.price, d)} <span className="small muted">{PRICE[a.quote.price_type]} · {utc(a.quote.market_time)}</span></p>}
      {a.quote?.bid !== null && a.quote?.bid !== undefined && <p className="small muted">Bid {n(a.quote.bid, d)} · Ask {n(a.quote.ask, d)} · Mid {n(a.quote.mid, d)}</p>}
      <div className={`scenario side-${s.side.toLowerCase()}`}>
        {s.side !== "WAIT" && <p><strong>Skenario edukatif {s.side}</strong>{expired && <span className="chip small warn"> kedaluwarsa</span>}</p>}
        {s.side !== "WAIT" && <dl className="levels">
          <div><dt>Entry</dt><dd>{n(s.entry, d)}</dd></div><div><dt>SL</dt><dd>{n(s.sl, d)}</dd></div>
          <div><dt>TP</dt><dd>{n(s.tp, d)}</dd></div><div><dt>RR</dt><dd>{n(s.rr, 2)}</dd></div>
        </dl>}
        {s.side !== "WAIT" && <p className="small"><strong>Batal bila:</strong> {s.invalidation.join(" ")}</p>}
        <p className="small muted">Candle tertutup terakhir {utc(a.last_closed_at)}{s.valid_until && s.side !== "WAIT" ? ` · berlaku sampai ${utc(s.valid_until)}` : ""} · diambil {utc(a.fetched_at)}</p>
      </div>
      <details>
        <summary>Detail perhitungan</summary>
        <ul className="small">
          {s.reasons.map((r) => <li key={r}>{r}</li>)}
          {a.indicators ? <>
            <li>EMA20 {n(a.indicators.ema20, d)} · EMA50 {n(a.indicators.ema50, d)} (5 candle lalu {n(a.indicators.ema50_prev, d)}) · ATR14 {n(a.indicators.atr14, d)}</li>
            <li>Close {n(a.close, d)} · tren {a.trend === "UP" ? "naik" : a.trend === "DOWN" ? "turun" : "belum jelas"}</li>
            <li>Support swing {a.support ? `${n(a.support.price, d)} (${utc(a.support.time)})` : "–"} · resistance swing {a.resistance ? `${n(a.resistance.price, d)} (${utc(a.resistance.time)})` : "–"}</li>
          </> : <li>Indikator belum dihitung: {a.status_reason}</li>}
          <li>Aturan {a.rules}: tren = EMA20 vs EMA50 + kemiringan EMA50; entry dekat swing (≤1,5 ATR); SL = swing ± 0,5 ATR; TP = swing berlawanan; RR minimal 1,5; berlaku 4 candle; candle berentang rendah (heuristik konservatif: di bawah 5% rentang median jendela) tetap dihitung di EMA dan ATR14, tetapi menahan skenario bila ada di 15 candle terakhir dan tidak dipakai sebagai swing.</li>
          {a.forming_dropped && <li>Candle yang masih berjalan tidak dipakai.</li>}
          {a.issues.length > 0 && <li>Catatan data: {a.issues.slice(0, 3).join("; ")}</li>}
          <li>Snapshot {a.snapshot_id} · aturan {a.rules}. Bukan sinyal atau rekomendasi; tanpa order, broker, atau ukuran posisi.</li>
        </ul>
      </details>
    </div>
  );
}

export function ActiveList({ active }: { active: NonNullable<MarketPayload["active"]> }) {
  const row = (x: Activity, metric: string) => <li key={x.instrument}><strong>{x.instrument}</strong> {metric}{x.mock ? " · DEMO" : ""}{x.replay ? " · REPLAY" : ""}{x.note ? <span className="small muted"> · {x.note}</span> : null}</li>;
  const when = [...active.crypto, ...active.fx_metal][0]?.fetched_at;
  return (
    <div className="market-card" aria-label="Aset aktif">
      <p className="small muted">Hanya {active.crypto.length + active.fx_metal.length} aset dalam cakupan rilis, diurutkan per kelompok · data H1 {utc(when)}</p>
      {active.crypto.length > 0 && <><p className="small"><strong>Crypto</strong> (Binance: volume 24 jam dibanding rata-rata hari sebelumnya)</p>
      <ol className="small">{active.crypto.map((x) => row(x, x.relative_volume === null ? "–" : `${x.relative_volume.toFixed(2)}× volume · ${n(x.change_pct_24h, 2)}% 24 jam · vol ${x.quote_volume_24h ? Math.round(x.quote_volume_24h).toLocaleString("id-ID") : "–"} USDT`))}</ol></>}
      {active.fx_metal.length > 0 && <><p className="small"><strong>Forex & metals</strong> (gerak 24 jam ÷ ATR14 H1, kekuatan tren; tanpa volume terpusat)</p>
      <ol className="small">{active.fx_metal.map((x) => row(x, x.move_atr === null ? "–" : `${x.move_atr.toFixed(2)} ATR · tren ${n(x.trend_strength, 2)}`))}</ol></>}
      <p className="small muted">“Ramai diberitakan” adalah kategori terpisah dari pencarian berita, bukan aktivitas market.</p>
    </div>
  );
}

/** Compact panels next to the chart. Loaded only on a click (shared server cache), never polled. */
/** `scope`: the server's "SYMBOL:TF" pairs; only those can be chosen (anything else would only return "belum tersedia"). */
export function MarketPanel({ scope = WATCH.map((s) => `${s}:H1`) }: { scope?: string[] }) {
  const symbols = [...new Set(scope.map((x) => x.split(":")[0]))], tfsOf = (sym: string) => TFS.filter((t) => scope.includes(`${sym}:${t}`));
  const [symbol, setSymbol] = useState(symbols[0] ?? "XAU/USD"), [tf, setTf] = useState<(typeof TFS)[number]>(tfsOf(symbols[0] ?? "").includes("H1") ? "H1" : tfsOf(symbols[0] ?? "")[0] ?? "H1"); // 1 jam by default, as in chat
  const [view, setView] = useState<MarketPayload | null>(null), [active, setActive] = useState<MarketPayload | null>(null);
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = async (q: string, set: (p: MarketPayload) => void) => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/mentor/market?${q}`), j = await r.json();
      if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
      set(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="market-panels">
      <details className="market-panel" onToggle={(e) => { if (e.currentTarget.open && !view) void load(`symbol=${encodeURIComponent(symbol)}&tf=${tf}`, setView); }}>
        <summary>Market</summary>
        <div className="row">
          <select aria-label="Instrumen" value={symbol} onChange={(e) => { setSymbol(e.target.value); if (!tfsOf(e.target.value).includes(tf)) setTf(tfsOf(e.target.value)[0] ?? "H1"); }}>{symbols.map((s) => <option key={s}>{s}</option>)}</select>
          <div role="group" aria-label="Timeframe">{tfsOf(symbol).map((t) => <button key={t} type="button" aria-pressed={tf === t} title={t} onClick={() => setTf(t)}>{TFL[t]}</button>)}</div>
          <button type="button" disabled={busy} onClick={() => load(`symbol=${encodeURIComponent(symbol)}&tf=${tf}`, setView)}>Muat</button>
        </div>
        {view?.analyses.map((a) => <MarketCard key={a.snapshot_id} a={a} />)}
      </details>
      <details className="market-panel" onToggle={(e) => { if (e.currentTarget.open && !active) void load("view=active", setActive); }}>
        <summary>Aset aktif</summary>
        <button type="button" disabled={busy} onClick={() => load("view=active", setActive)}>Perbarui</button>
        {active?.active && <ActiveList active={active.active} />}
      </details>
      {err && <p className="msg error small" role="alert">{err}</p>}
      <p className="small muted">Widget TradingView hanya tampilan; mentor tidak membacanya.</p>
    </div>
  );
}
