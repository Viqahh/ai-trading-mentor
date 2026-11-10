// TA6 M3 workspace UI (test provider): navigation + shared history, desktop split (keyboard, drag, limits, collapse),
// separate mobile cards with page and history scrolling, account menu, AI-off and loading states. Mechanics only, not mentor quality.
import { expect, test, type Page } from "./fixtures";
import { readFileSync } from "node:fs";

process.loadEnvFile(".env.local");
const panel = (page: Page) => page.getByRole("complementary", { name: "Mentor", exact: true });
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEV_USER_PASSWORD!);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
  await page.evaluate(() => localStorage.removeItem("mentor.conversation")); // a fresh conversation per test
  await page.reload();
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
}
const width = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().width));
const ask = async (page: Page, q: string) => {
  await page.getByLabel("Pesan").fill(q);
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(`Penjelasan konsep untuk: ${q}`)).toBeVisible();
};

test("navigation: Workspace ↔ Learning Hub share one conversation and its history; the hub has no chart but keeps the chart context visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const nav = page.getByRole("navigation", { name: "Navigasi utama" });
  await expect(nav.getByRole("link", { name: "Workspace" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await expect(page.getByLabel("Area chart").locator(".historical")).toBeVisible();
  await ask(page, "Apa itu candle close?");
  await nav.getByRole("link", { name: "Learning Hub" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(nav.getByRole("link", { name: "Learning Hub" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".historical")).toHaveCount(0); // no chart in the hub
  await expect(page.getByText("Penjelasan konsep untuk: Apa itu candle close?")).toBeVisible(); // same history
  await expect(panel(page).getByLabel("Konteks aktif")).toContainText("Historical chart data");
  await expect(panel(page).getByLabel("Konteks aktif")).toContainText("bukan data live");
  await expect(panel(page).getByRole("link", { name: "Lihat chart di Workspace" }).first()).toBeVisible();
  await panel(page).getByLabel("Konteks aktif").getByRole("button", { name: "Belajar tanpa chart" }).click();
  await expect(panel(page).getByLabel("Konteks aktif")).toContainText("Belajar konsep · tanpa chart");
  await nav.getByRole("link", { name: "Workspace" }).click();
  await expect(page.getByText("Penjelasan konsep untuk: Apa itu candle close?")).toBeVisible();
});

test("desktop split: starts at 30%, keyboard and pointer move it within 24–50%, the chart resizes, collapse/open keep focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  const canvas = ".historical-canvas";
  await expect(page.locator(canvas)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toBeHidden(); // mobile-only controls (the desktop has the splitter)
  await expect(panel(page).getByLabel("Konteks aktif").getByRole("button", { name: "Detail" })).toBeHidden();
  await expect(panel(page).getByLabel("Konteks aktif")).toContainText("bukan data live"); // details always shown on desktop
  const sep = page.getByRole("separator", { name: "Ubah lebar panel mentor" });
  await expect(sep).toHaveAttribute("aria-valuenow", "30");
  const chart0 = await width(page, canvas);
  await sep.focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft");
  await expect(sep).toHaveAttribute("aria-valuenow", "50"); // max
  await expect.poll(() => width(page, canvas)).toBeLessThan(chart0 - 200); // chart follows the panel
  await page.keyboard.press("End");
  await expect(sep).toHaveAttribute("aria-valuenow", "24"); // min
  const mentorMin = await width(page, "aside.panel");
  expect(mentorMin).toBeGreaterThanOrEqual(400); // readable floor (composer row)
  await page.keyboard.press("Home");
  await expect(sep).toHaveAttribute("aria-valuenow", "50");
  const box = (await sep.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(1440 * 0.65, box.y + 200, { steps: 8 });
  await page.mouse.up();
  await expect(sep).toHaveAttribute("aria-valuenow", "35");
  await panel(page).getByRole("button", { name: "Tutup mentor" }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Buka mentor" })).toBeFocused();
  await expect.poll(() => width(page, canvas)).toBeGreaterThan(1300);
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "Tutup mentor" })).toBeFocused();
});

test("mobile 390x844: chart on top, readable mentor below, page scroll reaches composer; chart and chat remain separate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await expect(page.locator(".historical")).toBeVisible();
  for (let i = 1; i <= 3; i++) await ask(page, `Mobile ${i}: apa itu support?`);
  const m = await page.evaluate(() => ({
    page: document.documentElement.scrollHeight, vh: innerHeight, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    chartTop: document.querySelector(".chart")!.getBoundingClientRect().top, chartH: document.querySelector(".chart")!.getBoundingClientRect().height,
    panelTop: document.querySelector(".panel")!.getBoundingClientRect().top,
  }));
  expect(m.page).toBeGreaterThan(m.vh); // D-82: the two cards extend beyond the viewport
  expect(m.overflowX).toBe(false);
  expect(m.chartTop).toBeLessThan(m.panelTop); // chart above the mentor
  expect(m.chartH).toBeGreaterThanOrEqual(320);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  await expect(page.getByRole("separator")).toHaveCount(0);
  await panel(page).getByRole("button", { name: /Pilih mode/ }).click();
  await expect(page.locator(".chart")).toBeVisible();
  await panel(page).getByRole("button", { name: /Pilih mode/ }).click();
  await expect(page.locator(".chart")).toBeVisible();
});

test("account menu shows the signed-in address and signs out", async ({ page }) => {
  await login(page);
  await page.getByLabel("Menu akun").click();
  await expect(page.getByText(process.env.DEV_USER_A_EMAIL!)).toBeVisible();
  await page.getByRole("button", { name: "Keluar akun" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("states: loading stage, AI off (no provider) and a retryable error are shown in the new panel", async ({ page }) => {
  await login(page);
  await page.getByLabel("Pesan").fill("[slow] apa itu wick?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(panel(page).getByRole("status").filter({ hasText: /^Menyusun jawaban…/ })).toBeVisible(); // loading
  await expect(page.getByText("Penjelasan konsep untuk: [slow] apa itu wick?")).toBeVisible();
  await page.route("**/turns", (r) => r.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ code: "PROVIDER_UNCONFIGURED", message: "x", retryable: false, request_id: "m3" }) }));
  await page.getByLabel("Pesan").fill("AI mati?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("Mentor AI nyata belum aktif");
  await page.route("**/turns", (r) => r.fulfill({ status: 504, contentType: "application/json",
    body: JSON.stringify({ code: "PROVIDER_TIMEOUT", message: "x", retryable: true, request_id: "m3" }) }));
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("terlalu lama merespons");
  await expect(panel(page).getByRole("button", { name: "Coba lagi" })).toBeVisible();
});

// M3 revision (owner review of 5b534ae): at 390×844 the conversation had ~125 px with a chart; at 375×560 the page grew
// past the viewport (622 px) and the composer was cut off.
test("mobile comfort: the chart collapses on request, the context is one row + Detail, the conversation keeps reading room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await expect(page.locator(".historical")).toBeVisible();
  for (let i = 1; i <= 3; i++) await ask(page, `Ruang ${i}: apa itu support?`);
  const conv = () => page.locator(".conversation").evaluate((e) => e.getBoundingClientRect().height);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  const hide = page.getByRole("button", { name: "Sembunyikan chart" });
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  expect(await conv()).toBeGreaterThanOrEqual(200);
  await hide.click();
  await expect(page.locator(".historical")).toBeHidden();
  await expect(page.getByRole("button", { name: "Tampilkan chart" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Tampilkan chart" })).toBeFocused();
  expect(await conv()).toBeGreaterThanOrEqual(360);
  const card = panel(page).getByLabel("Konteks aktif");
  await expect(card).toContainText("Historical chart data"); // historical marker stays in the one-row card
  await expect(card.getByText(/bukan data live/)).toBeHidden();
  await card.getByRole("button", { name: "Detail" }).click();
  await expect(card.getByText(/bukan data live/)).toBeVisible(); // snapshot time + limits one tap away
  await expect(panel(page).getByText("Untuk belajar, bukan rekomendasi jual atau beli.")).toBeVisible();
  await page.getByRole("button", { name: "Tampilkan chart" }).click();
  await expect(page.locator(".historical-canvas")).toBeVisible();

  await page.setViewportSize({ width: 375, height: 560 }); // small phone, or a phone with the keyboard open
  await page.reload();
  await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toHaveAttribute("aria-expanded", "true"); // a short screen no longer shrinks the chart
  expect(await fits()).toBe(true);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  expect(await conv()).toBeGreaterThanOrEqual(120);
  await page.getByLabel("Pesan").fill("Pesan panjang ".repeat(60));
  await expect(page.locator(".chart")).toBeVisible(); // typing does not change the independent chart card
  expect(await fits()).toBe(true);
  await expect(page.getByRole("button", { name: "Kirim" })).toBeInViewport();
  await page.getByLabel("Pesan").blur();
  await expect(page.locator(".chart")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toBeVisible(); // tall again: the chart in use opens
  await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
  await expect(panel(page).getByLabel("Konteks aktif")).toContainText("Uploaded image");
  await expect(page.getByRole("button", { name: "Tampilkan chart" })).toBeVisible(); // the image is the context: the chart steps aside
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeVisible(); // and the way back to it stays
});

// e28b5ff review: a chart opened on purpose on a short screen left the conversation ~24 px. The user's choice keeps a usable
// chart and readable chat remain accessible. D-83 gives each card its own room and restores scrolling inside history.
test("short screen, chart opened on purpose: the conversation keeps ≥ 360 px (manual open, resize without reload, focus/blur, Detail)", async ({ page }) => {
  const room = () => page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const d = document.documentElement;
    return { conv: Math.round(r(".conversation").height), canvas: Math.round(r(".historical-canvas").height),
      pageOverflow: d.scrollHeight - innerHeight, overflowX: d.scrollWidth > d.clientWidth };
  });
  const usable = async (label: string) => {
    const m = await room();
    expect.soft(m.conv, `${label}: conversation`).toBeGreaterThanOrEqual(360);
    expect.soft(m.canvas, `${label}: chart canvas`).toBeGreaterThanOrEqual(320);
    expect.soft(m.pageOverflow, `${label}: the two cards extend beyond the viewport`).toBeGreaterThan(0);
    const natural = await page.locator(".conversation").evaluate(e => ({height:e.clientHeight, content:e.scrollHeight, font:parseFloat(getComputedStyle(e).fontSize)}));
    expect.soft(natural.content, label).toBeGreaterThan(natural.height);
    expect.soft(natural.height, label).toBeLessThanOrEqual(600);
    expect.soft(natural.font, label).toBeGreaterThanOrEqual(17);
    expect.soft(m.overflowX, label).toBe(false);
    await expect(panel(page).getByText("Untuk belajar, bukan rekomendasi jual atau beli.")).toBeVisible();
    await expect(panel(page).getByLabel("Konteks aktif")).toContainText("Historical chart data");
    await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toBeVisible();
    await panel(page).getByRole("button", { name: "Kirim" }).scrollIntoViewIfNeeded(); // page scroll reaches the composer below the bounded chat viewport
    await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
    await expect(page.getByLabel("Pesan")).toBeInViewport();
    await expect(panel(page).getByRole("button", { name: "Kirim" })).toBeInViewport();
    await page.evaluate(() => scrollTo(0, 0));
  };
  // 1. Manual open at 375×560 (auto mode collapsed it).
  await page.setViewportSize({ width: 375, height: 560 });
  await login(page);
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  for (let i = 1; i <= 3; i++) await ask(page, `Pendek ${i}: apa itu support?`);
  await page.getByRole("button", { name: "Sembunyikan chart" }).click();
  await page.getByRole("button", { name: "Tampilkan chart" }).click();
  await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toHaveAttribute("aria-expanded", "true");
  await usable("375×560 manual open");
  // 3. Focus then blur the textarea; open the context Detail.
  await page.getByLabel("Pesan").focus();
  await expect(page.locator(".chart")).toBeVisible();
  await page.getByLabel("Pesan").blur();
  await usable("after focus/blur");
  await panel(page).getByLabel("Konteks aktif").getByRole("button", { name: "Detail" }).click();
  await expect(panel(page).getByLabel("Konteks aktif").getByText(/bukan data live/)).toBeVisible();
  await usable("Detail open");
  // 2. Open at 390×844 on purpose, then shrink without a reload: the choice stays, the conversation keeps its room.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Sembunyikan chart" }).click();
  await page.getByRole("button", { name: "Tampilkan chart" }).click();
  expect.soft((await room()).overflowX, "390×844").toBe(false);
  await page.setViewportSize({ width: 375, height: 560 });
  await expect(page.getByRole("button", { name: "Sembunyikan chart" })).toHaveAttribute("aria-expanded", "true");
  await usable("844 → 560 without reload");
  await page.setViewportSize({ width: 390, height: 667 });
  await usable("390×667");
  expect.soft((await room()).overflowX, "390×667").toBe(false);
});

// D-86: official TradingView widget for viewing only (stubbed here: see e2e/fixtures.ts). The mentor's context never comes from it.
/** What the real widget emits after its own native symbol search / timeframe change (see e2e/fixtures.ts). */
const tvEmit = (page: Page, k: "ready" | "error") => page.evaluate((x) => (window as unknown as { __tvEmit: (k: string) => void }).__tvEmit(x), k);
const tvCreated = (page: Page) => page.evaluate(() => (window as unknown as { __tvCreated?: number }).__tvCreated ?? 0);
test("TradingView widget: native symbol search and timeframe only, typing never recreates it; context and image stay; learning example separate", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const tv = page.getByRole("region", { name: "Chart TradingView" });
  await expect(page.getByRole("button", { name: "Chart TradingView" })).toHaveAttribute("aria-pressed", "true"); // default view
  await expect(tv.getByText("Untuk dibahas dengan mentor, unggah screenshot chart.")).toBeVisible();
  await expect(tv.locator("tv-advanced-chart")).toHaveAttribute("symbol", "BINANCE:BTCUSDT");
  await expect(tv.locator("tv-advanced-chart")).toHaveAttribute("allow-symbol-change", ""); // the widget's own symbol search
  // No outside symbol/timeframe list that could go stale: the only select is the D-94 display-zone control.
  await expect(tv.getByRole("combobox")).toHaveCount(1);
  await expect(tv.getByRole("combobox", { name: "Zona waktu chart" })).toHaveCount(1);
  await expect(tv.getByRole("combobox", { name: "Zona waktu chart" }).locator("option")).toHaveText(["UTC", "WIB (UTC+7)", "WITA (UTC+8)", "WIT (UTC+9)"]);
  await expect.poll(() => tvCreated(page)).toBe(1);
  await expect(tv.getByRole("status")).toHaveCount(0); // loading cleared by the ready event
  const card = panel(page).getByLabel("Konteks aktif");
  await expect(card).toContainText("Belajar konsep · tanpa chart");
  await expect(card).not.toContainText("TA4"); // internal roadmap labels are not shown to users
  await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
  await expect(card).toContainText("Uploaded image · belum dikirim");
  await page.getByLabel("Pesan").pressSequentially("apa itu support?");
  expect(await tvCreated(page)).toBe(1); // same element through every keystroke
  await expect(card).toContainText("Uploaded image · belum dikirim"); // the widget never touches the mentor's context or the image
  await expect(page.getByLabel("Pesan")).toHaveValue("apa itu support?");
  await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
  await panel(page).getByRole("button", { name: "Hapus gambar" }).click();
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await expect(page.locator(".historical")).toBeVisible(); // the learning example is separate and labelled
  await expect(page.getByText("Data lama yang tetap, bukan live. Mentor bisa membahas contoh ini langsung tanpa screenshot.")).toBeVisible();
  await expect(page.locator(".historical").getByText("Historical chart data")).toBeVisible();
  await expect(tv).toBeHidden();
  await expect(card).toContainText("Historical chart data");
  await page.getByRole("button", { name: "Chart TradingView" }).click();
  await expect(tv).toBeVisible();
  expect(await tvCreated(page)).toBe(1); // switching back shows the same widget
  await expect(card).toContainText("Historical chart data"); // viewing the widget does not change the mentor's context
});

test("TradingView widget that cannot load says so clearly; chat and upload keep working", async ({ page }) => {
  await page.route(/^https:\/\/(widgets|www)\.tradingview-widget\.com\//, (r) => r.abort());
  await login(page);
  await expect(page.getByRole("region", { name: "Chart TradingView" }).getByRole("status")).toContainText("Chart TradingView gagal dimuat");
  await expect(panel(page).getByRole("button", { name: "Upload image" })).toBeEnabled();
  await ask(page, "Apa itu wick?");
});

// Lifecycle (review of fcb6b26): a defined element is not a ready chart; only the widget's own ready/error events decide.
const LOADING = "Menyiapkan widget TradingView…";
const FAILED = "Chart TradingView gagal dimuat";
test("TradingView lifecycle: defined but not ready keeps loading until the timeout, then fails; a later ready recovers on the same element", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => { (window as unknown as { __tvMode: string }).__tvMode = "pending"; });
  await login(page);
  const tv = page.getByRole("region", { name: "Chart TradingView" });
  await expect.poll(() => page.evaluate(() => !!customElements.get("tv-advanced-chart"))).toBe(true);
  await page.clock.fastForward(5000);
  await expect(tv.getByRole("status")).toHaveText(LOADING); // registered, still no ready event
  await page.clock.fastForward(11000);
  await expect(tv.getByRole("status")).toContainText(FAILED);
  await tvEmit(page, "ready");
  await expect(tv.getByRole("status")).toHaveCount(0);
  expect(await tvCreated(page)).toBe(1);
});

test("TradingView lifecycle: ready clears loading; an error after ready shows a dismissible note, keeps the element, chat and upload", async ({ page }) => {
  await login(page);
  const tv = page.getByRole("region", { name: "Chart TradingView" });
  await expect(tv.getByRole("status")).toHaveCount(0); // ready event received
  await tvEmit(page, "error"); // an instrument without data picked in the widget's own search; the real widget sends no recovery event
  await expect(tv.getByRole("status")).toContainText("Data instrumen ini tidak tersedia di widget TradingView. Pilih simbol lain");
  expect(await tvCreated(page)).toBe(1);
  await expect(panel(page).getByRole("button", { name: "Upload image" })).toBeEnabled();
  await tv.getByRole("button", { name: "Tutup pesan" }).click();
  await expect(tv.getByRole("status")).toHaveCount(0);
  await tvEmit(page, "error"); // a later error shows the note again
  await expect(tv.getByRole("status")).toContainText("Data instrumen ini tidak tersedia");
  expect(await tvCreated(page)).toBe(1);
  await ask(page, "Apa itu wick?");
});

test("TradingView lifecycle: a module request that never finishes shows loading, then the timeout message; chat stays usable", async ({ page }) => {
  await page.clock.install();
  await page.route(/^https:\/\/(widgets|www)\.tradingview-widget\.com\//, () => {}); // never answered
  await login(page);
  const tv = page.getByRole("region", { name: "Chart TradingView" });
  await expect(tv.getByRole("status")).toHaveText(LOADING);
  await page.clock.fastForward(16000);
  await expect(tv.getByRole("status")).toContainText(FAILED);
  await expect(panel(page).getByRole("button", { name: "Upload image" })).toBeEnabled();
});

test("mobile 390x844 and the hub: a large widget card above the mentor, page scroll, own chat scroll, reachable composer; no chart in the hub", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const m = await page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const c = document.querySelector(".conversation")!;
    return { frame: Math.round(r(".tv-frame").height), chartTop: r(".chart").top, panelTop: r(".panel").top, ownScroll: getComputedStyle(c).overflowY,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  expect(m.frame).toBeGreaterThanOrEqual(360);
  expect(m.chartTop).toBeLessThan(m.panelTop);
  expect([m.ownScroll, m.overflowX]).toEqual(["auto", false]);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Learning Hub" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.locator(".chart, tv-advanced-chart")).toHaveCount(0);
});
