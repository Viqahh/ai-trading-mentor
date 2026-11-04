"use client";
import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "./Appearance";

// D-86: the official free TradingView Advanced Chart web component, for viewing only. The mentor never reads it: no candles,
// indicators, DOM or automatic screenshots are taken from the widget; the user uploads a screenshot through the image flow.
// Module and element as rendered by TradingView's own widget docs (Oct 2026): widgets.tradingview-widget.com/w/en/tv-advanced-chart.js
// → <tv-advanced-chart>, which draws in an iframe on www.tradingview-widget.com (see the frame-src header in next.config.ts).
export const TRADINGVIEW_MODULE = "https://widgets.tradingview-widget.com/w/en/tv-advanced-chart.js";
const LOAD_TIMEOUT_MS = 15000;

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "tv-advanced-chart": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        symbol: string; interval: string; timezone: string; theme: string; "chart-type": string; "allow-symbol-change": string;
      };
    }
  }
}

/** One module load per page; every mount shares it. Resolves once the element is defined, rejects if the script fails.
 *  Defined is not ready: readiness comes only from the widget's own lifecycle events (see the component). */
let loading: Promise<void> | null = null;
function loadModule(): Promise<void> {
  if (customElements.get("tv-advanced-chart")) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.type = "module"; s.src = TRADINGVIEW_MODULE;
    s.onerror = () => reject(new Error("module"));
    document.head.appendChild(s);
    customElements.whenDefined("tv-advanced-chart").then(() => resolve());
  }).catch((e) => { loading = null; throw e; }); // a later mount may retry
  return loading;
}

// D-94: display zone of the widget only (the module's own timezone attribute, applied live on the same element). It is never the
// zone of a question or of an uploaded screenshot. Stored per browser. The widget only knows TradingView's listed zones (real widget,
// 4 Nov 2026): Asia/Makassar and Asia/Jayapura are not listed and are ignored (keeps the previous zone; UTC on a fresh load), so WITA
// and WIT use listed zones at the same fixed offset, none with daylight saving. Rendered times: e2e/chart-zone-real.spec.ts (TV_REAL=1).
const ZONES = [["UTC", "Etc/UTC", "UTC"], ["WIB", "Asia/Jakarta", "WIB (UTC+7)"], ["WITA", "Asia/Singapore", "WITA (UTC+8)"], ["WIT", "Asia/Tokyo", "WIT (UTC+9)"]] as const;
type Zone = (typeof ZONES)[number][0];
const ZONE_KEY = "aurum.chartZone";
let memoryZone: Zone = "UTC"; // when storage is unavailable
const isZone = (z: unknown): z is Zone => ZONES.some(([k]) => k === z);
const readZone = (): Zone => { try { const z = localStorage.getItem(ZONE_KEY); return isZone(z) ? z : memoryZone; } catch { return memoryZone; } };
const subscribeZone = (cb: () => void) => { addEventListener("aurum-chart-zone", cb); addEventListener("storage", cb); return () => { removeEventListener("aurum-chart-zone", cb); removeEventListener("storage", cb); }; };
const pickZone = (z: Zone) => { memoryZone = z; try { localStorage.setItem(ZONE_KEY, z); } catch { /* memory only */ } dispatchEvent(new Event("aurum-chart-zone")); };

function TradingViewChart() {
  const zone = useSyncExternalStore(subscribeZone, readZone, () => "UTC" as Zone);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "data-error">("loading");
  const frame = useRef<HTMLDivElement>(null);
  const theme = useTheme(); // D-92: the module's own theme attribute (light | dark) on the same element; no remount
  // The official module dispatches tv-widget-ready once per element (verified in the module and on the real widget: not again
  // after a symbol or timeframe change) and tv-widget-error (bubbling, composed) whenever data fails, also after ready. Only the
  // event names are used; the chart's data never leaves the widget. Listeners go on before the module loads. Before ready, an
  // error or no event within the timeout means the chart failed (a late first ready still recovers). After ready the widget
  // shows its own "symbol doesn't exist / change symbol" screen and sends no recovery signal, so the note is dismissible.
  useLayoutEffect(() => {
    const el = frame.current!;
    let live = true;
    const t = setTimeout(() => setStatus((s) => (s === "loading" ? "failed" : s)), LOAD_TIMEOUT_MS);
    const ready = () => { clearTimeout(t); setStatus("ready"); };
    const failed = () => { clearTimeout(t); if (live) setStatus((s) => (s === "ready" || s === "data-error" ? "data-error" : "failed")); };
    el.addEventListener("tv-widget-ready", ready);
    el.addEventListener("tv-widget-error", failed);
    loadModule().catch(failed);
    return () => { live = false; clearTimeout(t); el.removeEventListener("tv-widget-ready", ready); el.removeEventListener("tv-widget-error", failed); };
  }, []);
  return (
    <section className="tv" aria-label="Chart TradingView">
      <p className="tv-note small">Cari simbol dan pilih timeframe langsung di widget. Hanya tampilan; mentor tidak membaca widget ini. Untuk dibahas dengan mentor, unggah screenshot chart.</p>
      <div className="tv-zone small">
        <label htmlFor="tv-zone">Zona waktu chart</label>
        <select id="tv-zone" value={zone} onChange={(e) => isZone(e.target.value) && pickZone(e.target.value)} aria-describedby="tv-zone-note">
          {ZONES.map(([k, , label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <span id="tv-zone-note" className="muted">Hanya tampilan widget. Screenshot dan pertanyaanmu tetap memakai zona yang kamu tulis.</span>
      </div>
      {status === "loading" && <p className="small muted" role="status">Menyiapkan widget TradingView…</p>}
      {status === "failed" && <p className="tv-failed" role="status">Chart TradingView gagal dimuat (jaringan, pemblokir konten, atau data simbol tidak tersedia). Chat dan upload screenshot tetap bisa dipakai.</p>}
      {status === "data-error" && (
        <p className="tv-failed" role="status">
          Data instrumen ini tidak tersedia di widget TradingView. Pilih simbol lain lewat pencarian di widget; chat dan upload screenshot tetap bisa dipakai.{" "}
          <button type="button" className="inline" onClick={() => setStatus("ready")}>Tutup pesan</button>
        </p>
      )}
      <div className="tv-frame" ref={frame}>
        {/* Symbol search and timeframe are the widget's own native controls (allow-symbol-change → allow_symbol_change in the
            module); symbol/interval never change, so the element is never recreated by re-renders nor removed on error. Theme and
            timezone change as attributes on the same element. */}
        <tv-advanced-chart symbol="BINANCE:BTCUSDT" interval="60" timezone={ZONES.find(([k]) => k === zone)![1]} theme={theme} chart-type="candles" allow-symbol-change="" />
      </div>
    </section>
  );
}

export default memo(TradingViewChart);
