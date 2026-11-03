// E2E never reaches the real TradingView network (D-86): every browser context serves a stub for the widget origins, so the
// suite stays deterministic offline. The stub models the official element's lifecycle: like the real module it dispatches
// tv-widget-ready or tv-widget-error (bubbling, composed) on the element after it connects. Like the real module (verified on
// the real widget), ready comes at most once per element; later changes inside the widget may only bring tv-widget-error.
// window.__tvMode picks the outcome per emission: "ready" (default), "error", or "pending" (defined but never ready).
// window.__tvEmit("ready" | "error") dispatches one event: "ready" only models a late FIRST ready; "error" models an
// instrument without data picked in the widget's own symbol search (tv-widget-error, no recovery event follows).
// Real-widget behaviour is checked separately in a real browser (docs/reviews/d86-screens) and is not claimed by these tests.
import { test as base, type BrowserContext } from "@playwright/test";

export { expect, type Browser, type Page } from "@playwright/test";
export const TV_ORIGINS = /^https:\/\/(widgets|www)\.tradingview-widget\.com\//;
const STUB = `window.__tvEmit = (k) => document.querySelectorAll("tv-advanced-chart").forEach((el) => el.dispatchEvent(k === "ready"
  ? new CustomEvent("tv-widget-ready", { bubbles: true, composed: true })
  : new CustomEvent("tv-widget-error", { bubbles: true, composed: true, detail: { type: "no-data" } })));
customElements.define("tv-advanced-chart", class extends HTMLElement {
  static observedAttributes = ["timezone"];
  attributeChangedCallback(n, o, v) { (window.__tvTz = window.__tvTz || []).push(v); }
  connectedCallback() { window.__tvCreated = (window.__tvCreated || 0) + 1; this.shadowRoot || this.attachShadow({ mode: "open" }); this.render(); }
  render() {
    this.shadowRoot.textContent = "TV-STUB " + this.getAttribute("symbol") + " " + this.getAttribute("interval");
    const mode = window.__tvMode || "ready";
    if (mode === "pending") return;
    setTimeout(() => this.dispatchEvent(mode === "ready" ? new CustomEvent("tv-widget-ready", { bubbles: true, composed: true })
      : new CustomEvent("tv-widget-error", { bubbles: true, composed: true, detail: { type: "no-data" } })), 50);
  }
});`;
export const stubTradingView = (c: BrowserContext) =>
  c.route(TV_ORIGINS, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: STUB }));

export const test = base.extend<object, object>({
  context: async ({ context }, provide) => { await stubTradingView(context); await provide(context); },
  browser: [async ({ browser }, provide) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (o) => { const c = await newContext(o); await stubTradingView(c); return c; };
    await provide(browser);
  }, { scope: "worker" }],
});
