// E2E never reaches the real TradingView network (D-86): every browser context serves a stub for the widget origins, so the
// suite stays deterministic offline. The stub only stands in for the element; real-widget behaviour is checked separately in
// a real browser (docs/reviews/d86-screens) and is not claimed by these tests.
import { test as base, type BrowserContext } from "@playwright/test";

export { expect, type Browser, type Page } from "@playwright/test";
export const TV_ORIGINS = /^https:\/\/(widgets|www)\.tradingview-widget\.com\//;
const STUB = `customElements.define("tv-advanced-chart", class extends HTMLElement {
  static observedAttributes = ["symbol", "interval"];
  connectedCallback() { window.__tvCreated = (window.__tvCreated || 0) + 1; this.shadowRoot || this.attachShadow({ mode: "open" }); this.render(); }
  attributeChangedCallback() { if (this.shadowRoot) this.render(); }
  render() { this.shadowRoot.textContent = "TV-STUB " + this.getAttribute("symbol") + " " + this.getAttribute("interval"); }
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
