"use client";
import { memo, useEffect, useState } from "react";

// D-86: the official free TradingView Advanced Chart web component, for viewing only. The mentor never reads it: no candles,
// indicators, DOM or automatic screenshots are taken from the widget; the user uploads a screenshot through the image flow.
// Module and element as rendered by TradingView's own widget docs (Oct 2026): widgets.tradingview-widget.com/w/en/tv-advanced-chart.js
// → <tv-advanced-chart>, which draws in an iframe on www.tradingview-widget.com (see the frame-src header in next.config.ts).
export const TRADINGVIEW_MODULE = "https://widgets.tradingview-widget.com/w/en/tv-advanced-chart.js";
export const TV_SYMBOLS = [
  { value: "BINANCE:BTCUSDT", label: "BTC/USDT" },
  { value: "BINANCE:ETHUSDT", label: "ETH/USDT" },
  { value: "OANDA:XAUUSD", label: "XAU/USD (emas)" },
  { value: "FX:EURUSD", label: "EUR/USD" },
] as const;
export const TV_INTERVALS = [
  { value: "15", label: "15m" }, { value: "60", label: "1j" }, { value: "240", label: "4j" }, { value: "1D", label: "1D" }, { value: "1W", label: "1W" },
] as const;
const LOAD_TIMEOUT_MS = 15000;

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "tv-advanced-chart": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        symbol: string; interval: string; timezone: string; theme: string; "chart-type": string;
      };
    }
  }
}

/** One module load per page; every mount shares it. Resolves once the element is defined, rejects on error/timeout. */
let loading: Promise<void> | null = null;
function loadModule(): Promise<void> {
  if (customElements.get("tv-advanced-chart")) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.type = "module"; s.src = TRADINGVIEW_MODULE;
    s.onerror = () => reject(new Error("module"));
    document.head.appendChild(s);
    const t = setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS);
    customElements.whenDefined("tv-advanced-chart").then(() => { clearTimeout(t); resolve(); });
  }).catch((e) => { loading = null; throw e; }); // a later mount may retry
  return loading;
}

function TradingViewChart() {
  const [symbol, setSymbol] = useState<string>(TV_SYMBOLS[0].value);
  const [interval, setTf] = useState<string>("60");
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    let live = true;
    loadModule().then(() => live && setStatus("ready"), () => live && setStatus("failed"));
    return () => { live = false; };
  }, []);
  return (
    <section className="tv" aria-label="Chart TradingView">
      <div className="tv-controls">
        <label>Simbol
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {TV_SYMBOLS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label>Timeframe
          <select value={interval} onChange={(e) => setTf(e.target.value)}>
            {TV_INTERVALS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
          </select>
        </label>
      </div>
      <p className="tv-note small">Hanya tampilan; mentor tidak membaca widget ini. Untuk dibahas dengan mentor, unggah screenshot chart.</p>
      {status === "failed" ? (
        <p className="tv-failed" role="status">Chart TradingView gagal dimuat (jaringan atau pemblokir konten). Chat dan upload screenshot tetap bisa dipakai.</p>
      ) : (
        <div className="tv-frame">
          {/* Attribute changes switch the same widget; it is never recreated while the page re-renders. */}
          <tv-advanced-chart symbol={symbol} interval={interval} timezone="Etc/UTC" theme="dark" chart-type="candles">
            <p className="small muted">{status === "loading" ? "Memuat chart TradingView…" : ""}</p>
          </tv-advanced-chart>
        </div>
      )}
    </section>
  );
}

export default memo(TradingViewChart);
