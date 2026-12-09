// D-92 brand (renamed Luna AI in D-103) + Light / Dark / System theme. Test provider; TradingView is the stub from fixtures.ts, so these tests
// prove the app passes the theme to the element without recreating it, not how the real widget paints (checked separately).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";

const theme = (page: Page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, pref: document.documentElement.dataset.themePref, stored: localStorage.getItem("aurum.theme") }));
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEV_USER_PASSWORD!);
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL(/127\.0\.0\.1:3100\/$/);
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
}
const pick = async (page: Page, name: "Terang" | "Gelap" | "Ikuti perangkat") => {
  await page.getByLabel("Menu akun").click();
  await page.getByRole("group", { name: "Tema" }).getByRole("button", { name }).click();
  await page.getByLabel("Menu akun").click();
};
/** WCAG contrast of an element's text against its rendered background: semi-transparent layers are composited over their parents. */
const contrast = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const rgba = (c: string) => { const v = c.match(/[\d.]+/g)!.map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
  const layers: number[][] = [];
  for (let n: Element | null = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; }
  const bg = layers.reverse().reduce((under, [r, g, b, a]) => [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)], [255, 255, 255]);
  const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const x = lum(rgba(getComputedStyle(el).color)), y = lum(bg);
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
});

test("brand: Luna AI in the title, header and login; the technical names stay", async ({ page }) => {
  await page.goto("/login");
  await expect(page).toHaveTitle("Luna AI");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Luna AI");
  await login(page);
  await expect(page.getByRole("link", { name: "Luna AI" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Mentor", exact: true })).toBeVisible();
  await expect(page.getByText("AI Trading Mentor")).toHaveCount(0);
  await expect(page.getByText(/A\/URUM/)).toHaveCount(0);
});

test("System by default follows the device, also while the page is open; nothing is stored", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await login(page);
  expect(await theme(page)).toEqual({ theme: "light", pref: "system", stored: null });
  await page.emulateMedia({ colorScheme: "dark" }); // device switches: no reload
  await expect.poll(async () => (await theme(page)).theme).toBe("dark");
  await expect(page.locator("tv-advanced-chart")).toHaveAttribute("theme", "dark");
});

test("an explicit choice is stored, survives reload and navigation, beats the device; Ikuti perangkat goes back to it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await login(page);
  await pick(page, "Gelap");
  expect(await theme(page)).toEqual({ theme: "dark", pref: "dark", stored: "dark" });
  await page.reload();
  expect((await theme(page)).theme).toBe("dark");
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Learning Hub" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  expect((await theme(page)).theme).toBe("dark");
  await page.getByLabel("Menu akun").click();
  await expect(page.getByRole("group", { name: "Tema" }).getByRole("button", { name: "Gelap" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("group", { name: "Tema" }).getByRole("button", { name: "Ikuti perangkat" }).click();
  expect(await theme(page)).toEqual({ theme: "light", pref: "system", stored: null });
});

test("the theme is applied before any app script runs (no flash) and hydration reports no mismatch", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && /hydrat|did not match/i.test(m.text())) errors.push(m.text()); });
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("aurum.theme", "dark"));
  await page.route(/\/_next\/static\/.*\.js/, (r) => r.abort()); // React never loads: only the inline head script can set it
  await page.goto("/login");
  expect(await theme(page)).toEqual({ theme: "dark", pref: "dark", stored: "dark" });
  await page.unrouteAll();
  await login(page);
  expect((await theme(page)).theme).toBe("dark");
  expect(errors).toEqual([]);
});

test("Auth pages: compact theme choice; the choice carries into the app", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/signup");
  await page.getByRole("group", { name: "Tema" }).getByRole("button", { name: "Terang" }).click();
  expect((await theme(page)).theme).toBe("light");
  await page.goto("/forgot");
  await expect(page.getByRole("group", { name: "Tema" }).getByRole("button", { name: "Terang" })).toHaveAttribute("aria-pressed", "true");
  await login(page);
  expect(await theme(page)).toEqual({ theme: "light", pref: "light", stored: "light" });
});

test("switching keeps the widget element, draft, image, context and conversation; only the widget's theme attribute changes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await login(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
  await page.getByLabel("Pesan").fill("draft tidak hilang");
  const card = page.getByLabel("Konteks aktif");
  await expect(card).toContainText("Uploaded image · belum dikirim");
  const conv = await page.evaluate(() => localStorage.getItem("mentor.conversation"));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __tvCreated?: number }).__tvCreated ?? 0)).toBe(1);
  await pick(page, "Terang");
  await expect(page.locator("tv-advanced-chart")).toHaveAttribute("theme", "light");
  await pick(page, "Gelap");
  await expect(page.locator("tv-advanced-chart")).toHaveAttribute("theme", "dark");
  expect(await page.evaluate(() => (window as unknown as { __tvCreated?: number }).__tvCreated)).toBe(1);
  await expect(page.getByLabel("Pesan")).toHaveValue("draft tidak hilang");
  await expect(card).toContainText("Uploaded image · belum dikirim");
  await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mentor.conversation"))).toBe(conv);
});

for (const scheme of ["light", "dark"] as const) {
  test(`${scheme}: text, muted text, links, errors, primary buttons and the focus ring meet WCAG AA`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/login");
    await page.getByLabel("Email").fill("salah@example.test");
    await page.getByLabel("Password").fill("salah-sekali-1");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator(".login .error")).toHaveText("Email atau password salah."); // not Next's route announcer (also role=alert)
    for (const [what, sel] of [["text", ".login label"], ["muted", ".login .muted"], ["link", ".login a"], ["error", ".login .error"], ["primary button", ".login button.primary"]])
      expect(await contrast(page, sel), `${scheme} ${what}`).toBeGreaterThanOrEqual(4.5);
    await page.getByLabel("Email").focus();
    const ring = await page.getByLabel("Email").evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(ring).toBe("solid");
    await login(page);
    for (const [what, sel] of [["mentor text", ".panel h1"], ["muted", ".panel .muted"], ["chip", ".context-card .chip"], ["composer", ".composer textarea"], ["accent chip", ".context-card .chip.gold"], ["nav link", ".nav a"]])
      expect(await contrast(page, sel), `${scheme} ${what}`).toBeGreaterThanOrEqual(4.5);
  });
}

for (const scheme of ["light", "dark"] as const) for (const vp of [{ width: 390, height: 844 }, { width: 375, height: 560 }]) {
  test(`${scheme} phone ${vp.width}x${vp.height}: brand and account above navigation; account targets and menu fit`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.emulateMedia({ colorScheme: scheme });
    await login(page);
    // Wider text must not move the account below the brand or beyond the viewport.
    // This deliberately stresses layout instead of relying on one OS's font metrics.
    await page.addStyleTag({ content: ".topbar { font-family: Arial, sans-serif; } .topbar .nav a { font-size: 18px; letter-spacing: .04em; }" });
    for (const view of ["workspace", "hub"]) {
      const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
      const logo = await box(".logo"), account = await box(".account > summary"), nav = await box(".nav");
      expect(Math.abs(account.y - logo.y)).toBeLessThanOrEqual(1);
      expect(account.x).toBeGreaterThanOrEqual(logo.x + logo.width);
      expect(account.width).toBeGreaterThanOrEqual(44);
      expect(account.height).toBeGreaterThanOrEqual(44);
      expect(nav.y).toBeGreaterThanOrEqual(Math.max(logo.y + logo.height, account.y + account.height));
      for (const link of await page.locator(".nav a").all()) {
        const b = (await link.boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
      }
      await page.getByLabel("Menu akun").click();
      const menu = await box(".account .menu");
      expect(menu.x).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width).toBeLessThanOrEqual(vp.width);
      for (const button of await page.getByRole("group", { name: "Tema" }).getByRole("button").all()) {
        const b = (await button.boundingBox())!;
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.getByLabel("Menu akun").click();
      if (view === "workspace") {
        await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Learning Hub" }).click();
        await expect(page).toHaveURL(/\/learn$/);
      }
    }
  });
}


// D-93 image zoom on a phone, both themes: the dialog fits the screen, Tutup is a full touch target, Escape returns focus.
for (const scheme of ["light", "dark"] as const) for (const [w, h] of [[390, 844], [375, 560]] as const) {
  test(`${scheme} ${w}x${h}: image zoom fits the phone and closes from the keyboard`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: w, height: h });
    await login(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: readFileSync("fixtures/ta3/clear.png") });
    const open = page.getByRole("button", { name: "Perbesar pratinjau gambar" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Pratinjau gambar chart yang diunggah" });
    await expect(dialog.locator("img")).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect([box.x >= 0, box.y >= 0, box.x + box.width <= w, box.y + box.height <= h]).toEqual([true, true, true, true]);
    expect((await dialog.getByRole("button", { name: "Tutup" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (process.env.D93_SCREENS) await page.screenshot({ path: `docs/reviews/d93-screens/${scheme}-mobile-${w}x${h}-zoom.png` });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });
}
