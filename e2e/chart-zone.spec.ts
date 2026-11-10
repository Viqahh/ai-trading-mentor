// D-94 chart display zone. TradingView is the stub from fixtures.ts: this proves the app sets the module's own `timezone`
// attribute on the same element, keeps draft/image, stores the choice and makes no request. It says nothing about the time the
// widget renders: that is e2e/chart-zone-real.spec.ts (TV_REAL=1). The zone of a question or screenshot is not taken from here.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEV_USER_PASSWORD!);
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL(/127\.0\.0\.1:3100\/$/);
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
}
const tz = (page: Page) => page.locator("tv-advanced-chart").getAttribute("timezone");

for (const [w, h] of [[1440, 900], [390, 844], [375, 560]] as const) {
  test(`${w}x${h}: chart zone UTC by default; WIB updates the widget's timezone in place, keeps draft and image, persists, no request`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await login(page);
    const zone = page.getByLabel("Zona waktu chart");
    await expect(zone).toHaveValue("UTC");
    expect(await tz(page)).toBe("Etc/UTC");
    await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
    await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
    await page.getByLabel("Pesan").fill("draft tetap ada");
    const posts: string[] = [];
    page.on("request", (r) => { if (r.method() !== "GET") posts.push(r.url()); });
    await zone.scrollIntoViewIfNeeded();
    expect((await zone.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await zone.selectOption("WIB");
    expect(await tz(page)).toBe("Asia/Jakarta");
    for (const [v, id] of [["WITA", "Asia/Singapore"], ["WIT", "Asia/Tokyo"], ["WIB", "Asia/Jakarta"]] as const) { await zone.selectOption(v); expect(await tz(page)).toBe(id); }
    expect(await page.evaluate(() => (window as unknown as { __tvCreated?: number }).__tvCreated)).toBe(1); // same element, never recreated
    await expect(page.getByLabel("Pesan")).toHaveValue("draft tetap ada");
    await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
    expect(posts).toEqual([]); // no model call, no search, no upload
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.D94_SCREENS) await page.screenshot({ path: `docs/reviews/d94-zone/${w}x${h}-wib.png` });
    await page.reload();
    await expect(page.getByLabel("Zona waktu chart")).toHaveValue("WIB");
    expect(await tz(page)).toBe("Asia/Jakarta");
  });
}
