"use client";
import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, type UTCTimestamp, type Time } from "lightweight-charts";
import type { Annotation, HistoricalSnapshot } from "../contracts/context";
import { useTheme } from "./Appearance";

// D-92: canvas colours per theme (the canvas cannot read CSS variables). Market up/down colours stay; surfaces follow the theme.
const CHART = {
  dark: { bg: "#1e1d20", text: "#b4afa5", grid: "#333034", up: "#50b89d", down: "#d97875", ref: "#5fb394" },
  light: { bg: "#efebe1", text: "#5c584f", grid: "#ddd6c6", up: "#1f7a5c", down: "#b3443d", ref: "#05513d" },
};

const utc = (t: Time) => typeof t === "number" ? new Date(t * 1000).toISOString().slice(5, 16).replace('T',' ') + " UTC" : String(t);
export default function HistoricalChart({ snapshot: s, annotations }: { snapshot: HistoricalSnapshot; annotations: Annotation[] }) {
  const canvas = useRef<HTMLDivElement>(null);
  const c = CHART[useTheme()];
  useEffect(() => {
    const chart = createChart(canvas.current!, { autoSize: true,
      layout: { background: { type: ColorType.Solid, color: c.bg }, textColor: c.text, attributionLogo: true },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      handleScroll: false, handleScale: false, localization: { timeFormatter: utc },
      timeScale: { timeVisible: true, secondsVisible: false, tickMarkFormatter: (t: Time) => typeof t === "number" ? new Date(t * 1000).toISOString().slice(11,16) : utc(t) },
    });
    const series = chart.addSeries(CandlestickSeries, { upColor: c.up, downColor: c.down, borderVisible: false,
      wickUpColor: c.up, wickDownColor: c.down, priceFormat: { type: "price", precision: 8, minMove: 0.00000001 } });
    series.setData(s.candles.map(c => ({ time: Date.parse(c.time) / 1000 as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    for (const a of s.user_annotations) series.createPriceLine({ price: a.price, color: c.ref, lineWidth: 1, axisLabelVisible: true, title: "Reference pendidikan" });
    createSeriesMarkers(series, annotations.filter(a=>a.snapshot_id===s.context.snapshot_id).map(a=>({
      time: Date.parse(a.time)/1000 as UTCTimestamp, price:a.price, position:"atPriceMiddle" as const,
      shape:"circle" as const, color:c.ref, text:String(a.number), id:a.evidence_ref,
    })));
    const fit = () => chart.timeScale().fitContent(); fit(); chart.timeScale().subscribeSizeChange(fit);
    return () => { chart.timeScale().unsubscribeSizeChange(fit); chart.remove(); };
  }, [s, annotations, c]);
  return <section className="historical" aria-label="Chart historis">
    <header><strong>{s.context.symbol} · {s.context.timeframe} · UTC</strong><br/>
      <span className="chip gold">Historical chart data</span> <span className="small">{s.context.market_time}</span>
    </header>
    <div className="historical-canvas" ref={canvas} role="img" aria-label="16 candle historis WETH/USDC; data lengkap tersedia di tabel candle" />
    <p className="small muted">Chainticks · Uniswap V2 (Ethereum). Execution ratio swap, bukan spot/live. Volume WETH; fee/slippage/rounding dan kelengkapan log membatasi interpretasi. Reference pendidikan bukan support/resistance approved. RSI/ATR tidak tersedia.</p>
    <details><summary>Data candle dan sumber</summary>
      <p className="small">Snapshot: {s.context.snapshot_id}<br/>Captured: {s.context.captured_at}<br/>Cutoff historis: {s.cutoff}</p>
      <div className="candle-table"><table><thead><tr><th>UTC</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume WETH</th><th>Closed</th></tr></thead>
      <tbody>{s.candles.map(c=><tr key={c.candle_id}><th>{c.time.slice(11,16)}</th>{[c.open,c.high,c.low,c.close].map((v,i)=><td key={i}>{v.toFixed(8)}</td>)}<td>{c.volume?.toFixed(8)??"Tidak tersedia"}</td><td>{c.closed?"Ya":"Belum selesai"}</td></tr>)}</tbody></table></div>
      <ol>{annotations.filter(a=>a.snapshot_id===s.context.snapshot_id).map(a=><li key={a.evidence_ref}>#{a.number} {a.label} · {a.time} · {a.price.toFixed(8)}</li>)}</ol>
      <p className="small">{s.attribution}</p>
      <p className="small"><a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™</a><br/>Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/<br/>Apache 2.0. Fixture development reviewed oleh agent; bukan review manusia/pilot.</p>
    </details>
  </section>;
}
