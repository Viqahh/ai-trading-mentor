// D-94 chart zone on the REAL TradingView widget (network; skipped unless TV_REAL=1, never part of CI). Same candle = same OHLC in
// the widget's legend; time = the crosshair label the widget draws on its canvas, captured from fillText in this test only (the app
// never reads the widget). No stub here, so this file imports Playwright directly, not ./fixtures. No POST is sent by these steps.
import { readFileSync } from "node:fs";
import { expect, test, type Frame, type Page } from "@playwright/test";

test.skip(!process.env.TV_REAL, "real widget check: run with TV_REAL=1");
test.setTimeout(240_000);
const OFFSET = { UTC: 0, WIB: 7, WITA: 8, WIT: 9 } as const;
type Zone = keyof typeof OFFSET;
const ZONES = Object.keys(OFFSET) as Zone[];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "03 Nov '26  00:00" as drawn → minutes since the epoch of the wall clock shown.
function wall(label: string): number {
  const m = /(\d{2}) ([A-Z][a-z]{2}) '(\d{2})\s+(\d{2}):(\d{2})/.exec(label);
  if (!m) throw new Error(`no time in ${JSON.stringify(label)}`);
  return Date.UTC(2000 + Number(m[3]), MONTHS.indexOf(m[2]), Number(m[1]), Number(m[4]), Number(m[5])) / 60000;
}
const widget = (page: Page): Frame => page.frames().find((f) => f.url().includes("tradingview-widget.com/embed-widget"))!;
const box = async (page: Page) => {
  const el = page.locator("tv-advanced-chart");
  await el.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); // the phone layout scrolls the chart away (composer, select)
  return (await el.boundingBox())!;
};

async function read(page: Page) {
  return widget(page).evaluate(() => {
    const w = window as unknown as { __drawn: string[] };
    const label = [...w.__drawn].reverse().find((t) => /\d{2} [A-Z][a-z]{2} '\d{2}/.test(t)) ?? "";
    return { label, ohlc: [...document.querySelectorAll('[class*="valueValue-"]')].map((e) => e.textContent!.trim()).filter(Boolean).slice(0, 4).join(" ") };
  });
}
/** Crosshair at a fraction of the chart width; the label is what the widget drew for this position. */
async function hover(page: Page, x: number) {
  const b = await box(page);
  await widget(page).evaluate(() => { (window as unknown as { __drawn: string[] }).__drawn.length = 0; });
  await page.mouse.move(b.x + x - 1, b.y + b.height * 0.4);
  await page.mouse.move(b.x + x, b.y + b.height * 0.4);
  await page.waitForTimeout(500);
  return read(page);
}
/** A new live bar may shift the chart: look around x for the candle with this OHLC. */
async function findCandle(page: Page, x: number, ohlc: string, step: number) {
  for (const d of [0, -1, 1, -2, 2, -3, 3]) {
    const r = await hover(page, x + d * step);
    if (r.ohlc === ohlc && r.label) return r;
  }
  throw new Error(`candle ${ohlc} not found near ${x}`);
}
async function pick(page: Page, zone: Zone) {
  await page.getByLabel("Zona waktu chart").selectOption(zone);
  await page.waitForTimeout(2500);
}
async function crop(page: Page) {
  const b = await box(page);
  return (await page.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: b.height } })).toString("base64");
}
/** Scan right to left for a candle whose UTC wall clock is hour 16: +7 stays on that date, +8 and +9 cross into the next one. */
async function candleAtUtcHour(page: Page, hour: number, step: number) {
  const b = await box(page);
  for (let x = b.width * 0.8; x > 60; x -= step) {
    const r = await hover(page, x);
    if (r.label && r.ohlc && new Date(wall(r.label) * 60000).getUTCHours() === hour) return { ...r, x };
  }
  throw new Error(`no candle at UTC hour ${hour}; box ${JSON.stringify(b)}, last ${JSON.stringify(await read(page))}`);
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`${w}x${h}: same candle shows UTC, +7, +8, +9 incl. date change; live, after theme, after reload; symbol, timeframe, draft, image kept`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await context.addInitScript(() => {
      const w = window as unknown as { __drawn: string[] };
      w.__drawn = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t: string, ...rest: [number, number]) { w.__drawn.push(String(t)); if (w.__drawn.length > 4000) w.__drawn.splice(0, 2000); return fill.call(this, t, ...rest); };
    });
    await page.goto("/login");
    await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
    await page.getByLabel("Password").fill(process.env.DEV_USER_PASSWORD!);
    await page.getByRole("button", { name: "Masuk" }).click();
    await page.waitForURL(/127\.0\.0\.1:3100\/$/);
    await page.locator("tv-advanced-chart").scrollIntoViewIfNeeded();
    await expect.poll(() => Boolean(widget(page)), { timeout: 30_000 }).toBe(true);
    await expect(page.getByText("Menyiapkan widget TradingView…")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(4000);
    await expect(page.getByLabel("Zona waktu chart")).toHaveValue("UTC");
    await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
    await page.getByLabel("Pesan").fill("draft tetap ada");
    await page.locator("tv-advanced-chart").scrollIntoViewIfNeeded();
    await page.evaluate(() => { (document.querySelector("tv-advanced-chart") as unknown as { __mark: number }).__mark = 1; });
    const posts: string[] = [];
    page.on("request", (r) => { if (r.method() !== "GET" && r.url().includes("127.0.0.1:3100")) posts.push(r.url()); });
    const step = w < 800 ? 3 : 4;

    // 1. The default instrument: four zones, live on the same element, then back to UTC.
    const base = await candleAtUtcHour(page, 16, step);
    const shots: { zone: string; label: string; ohlc: string; png: string }[] = [];
    const seen: Record<string, string> = {};
    for (const zone of [...ZONES, "UTC"] as Zone[]) {
      await pick(page, zone);
      const r = await findCandle(page, base.x, base.ohlc, step);
      expect(wall(r.label) - wall(base.label), `${zone}: ${r.label} vs UTC ${base.label}`).toBe(OFFSET[zone] * 60);
      seen[zone] = r.label;
      if (shots.length < 4) shots.push({ zone, label: r.label, ohlc: r.ohlc, png: await crop(page) });
    }
    // Date change: WIB stays on the UTC date, WITA and WIT are on the next one.
    expect(seen.WIB.slice(0, 2)).toBe(base.label.slice(0, 2));
    expect(seen.WITA.slice(0, 2)).not.toBe(base.label.slice(0, 2));
    expect(seen.WIT.slice(0, 2)).toBe(seen.WITA.slice(0, 2));
    console.log(`${w}x${h} OHLC ${base.ohlc}\n` + ZONES.map((z) => `  ${z}: ${seen[z]}`).join("\n"));

    // 2. Symbol and timeframe chosen in the widget survive a zone change (same element, frame not reloaded).
    const f = widget(page);
    await f.locator('button[aria-label="30 minutes"]:visible').first().click();
    await f.locator('button[aria-label="Symbol search"]:visible').first().click();
    await page.waitForTimeout(1500);
    await page.keyboard.type("ETHUSDT", { delay: 60 });
    await page.waitForTimeout(2500);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(4000);
    let navigations = 0;
    page.on("framenavigated", (x) => { if (x.url().includes("tradingview-widget.com")) navigations++; });
    const legend = () => widget(page).evaluate(() => [...document.querySelectorAll('[class*="title-quatTGAC"]')].slice(0, 2).map((e) => e.textContent).join(" · "));
    expect(await legend()).toMatch(/Ethereum.*· 30/);
    const ethX = (await box(page)).width * 0.5; // any candle: only 30m bars fit on a phone, the date change is step 1
    const eth = { ...(await hover(page, ethX)), x: ethX };
    await pick(page, "WIT");
    const ethWit = await findCandle(page, eth.x, eth.ohlc, step);
    expect(wall(ethWit.label) - wall(eth.label)).toBe(9 * 60);
    expect(await legend()).toMatch(/Ethereum.*· 30/);

    // 3. Theme is a separate attribute: the zone, symbol and timeframe stay.
    await page.evaluate(() => (window as unknown as { __aurumTheme: { set(v: string): void } }).__aurumTheme.set("light"));
    await page.waitForTimeout(3000);
    expect(await page.locator("tv-advanced-chart").getAttribute("theme")).toBe("light");
    await page.locator("tv-advanced-chart").scrollIntoViewIfNeeded();
    const lit = await findCandle(page, eth.x, eth.ohlc, step);
    expect(wall(lit.label) - wall(eth.label)).toBe(9 * 60);
    expect(await legend()).toMatch(/Ethereum.*· 30/);
    expect(await page.evaluate(() => (document.querySelector("tv-advanced-chart") as unknown as { __mark?: number }).__mark)).toBe(1);
    await expect(page.getByLabel("Pesan")).toHaveValue("draft tetap ada");
    await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
    expect(posts).toEqual([]);
    console.log(`${w}x${h} after symbol/timeframe/theme: frame navigations ${navigations}; ETH WIT ${lit.label} vs UTC ${eth.label}`);
    await page.evaluate(() => (window as unknown as { __aurumTheme: { set(v: string): void } }).__aurumTheme.set("dark"));

    // 4. A fresh load of each stored zone renders that zone (the default BTC 1h candle from step 1).
    for (const zone of ZONES) {
      await pick(page, zone);
      await page.reload();
      await expect(page.getByLabel("Zona waktu chart")).toHaveValue(zone);
      await page.locator("tv-advanced-chart").scrollIntoViewIfNeeded();
      await expect.poll(() => Boolean(widget(page)), { timeout: 30_000 }).toBe(true);
      await page.waitForTimeout(6000);
      const r = await findCandle(page, base.x, base.ohlc, step);
      expect(wall(r.label) - wall(base.label), `fresh ${zone}: ${r.label}`).toBe(OFFSET[zone] * 60);
    }

    if (process.env.TV_REAL_SHOTS) {
      const out = await context.newPage();
      await out.setContent(`<body style="margin:0;background:#fff;font:14px monospace">` + shots.map((s) => `<div style="padding:6px"><b>${s.zone}</b> tooltip “${s.label}” · O H L C ${s.ohlc}</div><img style="display:block;width:100%" src="data:image/png;base64,${s.png}">`).join("") + "</body>");
      await out.waitForTimeout(300);
      await out.screenshot({ path: `docs/reviews/d94-zone/real-four-zones-${w}.png`, fullPage: true });
      await out.close();
    }
  });
}
