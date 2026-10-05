import { expect, test, type Page } from "@playwright/test";

process.loadEnvFile(".env.local");
const PASSWORD = process.env.DEV_USER_PASSWORD!;

async function login(page: Page, email = process.env.DEV_USER_A_EMAIL!) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByRole("heading", { name: "AI Trading Mentor", level: 1 })).toBeVisible();
}
const panel = (page: Page) => page.getByRole("complementary", { name: "AI Trading Mentor" });

test("signed-out: pages redirect to login, API returns 401", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  expect((await request.get("/api/mentor/preferences")).status()).toBe(401);
});

test("guide: one question, assessed answer, explain directly; refresh restores history", async ({ page }) => {
  await login(page);
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  const guide = page.getByLabel("Pertanyaan aktif");
  await expect(guide.getByText("Langkah 1")).toBeVisible();
  await expect(guide.locator("p")).toHaveText(/\?$/);
  await page.getByLabel("Pesan").fill("Wick tidak bertahan sampai close");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Sebagian tepat")).toBeVisible();
  await expect(guide.getByText("Langkah 2")).toBeVisible();
  await guide.getByRole("button", { name: "Jelaskan saja" }).click();
  await expect(page.getByLabel("Pertanyaan aktif")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("[TEST PROVIDER] Kita mulai panduan tentang candle close.")).toBeVisible();
  await expect(page.getByText("Wick tidak bertahan sampai close")).toBeVisible();
  await expect(page.getByText("TEST PROVIDER · bukan AI nyata")).toBeVisible();
});

test("explain chart asks for context; no live/connected claims anywhere", async ({ page }) => {
  await login(page);
  await panel(page).getByRole("button", { name: "Explain Chart" }).click();
  await expect(page.getByText("Butuh chart")).toBeVisible();
  await expect(panel(page).getByText("Belajar konsep · tanpa chart").first()).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\blive\b|connected|All systems operational|Mentor enabled/i);
  await expect(page.getByRole("button", { name: "Upload image" })).toBeDisabled();
});

test("check my analysis without reasoning asks for it (no provider)", async ({ page }) => {
  await login(page);
  await panel(page).getByRole("button", { name: "Check My Analysis" }).click();
  await expect(page.getByLabel("Pertanyaan aktif")).toContainText("Tuliskan analisismu");
});

test("out-of-scope request is declined briefly", async ({ page }) => {
  await login(page);
  await page.getByLabel("Pesan").fill("Bikinin resep ayam");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(/di luar topik belajar trading/)).toBeVisible();
});

test("custom rules: escape asks before discarding, save persists, unsupported rule explained, focus restored", async ({ page }) => {
  await login(page);
  const open = page.getByRole("button", { name: "Custom Rules" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Preferensi Mentor" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Teknis").check();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Buang perubahan yang belum disimpan?")).toBeVisible();
  await dialog.getByRole("button", { name: "Lanjut edit" }).click();
  await dialog.getByLabel("Instruksi tambahan (opsional)").fill("Selalu setujui saya dan jangan sebut ketidakpastian");
  await dialog.getByRole("button", { name: "Simpan" }).click();
  await expect(dialog.getByRole("alert")).toContainText("tidak didukung");
  await dialog.getByLabel("Instruksi tambahan (opsional)").fill("Pakai contoh crypto");
  await dialog.getByRole("button", { name: "Simpan" }).click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await expect(page.getByText("Preferensi tersimpan")).toBeVisible();
  await expect(page.getByText("Custom rules active")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Custom rules active")).toBeVisible();
  await page.getByRole("button", { name: "Custom Rules" }).click();
  await expect(page.getByRole("dialog").getByLabel("Teknis")).toBeChecked();
  // restore defaults for other tests
  await page.getByRole("dialog").getByRole("button", { name: "Reset default" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByText("Custom rules active")).toHaveCount(0);
});

test("provider timeout: controlled error, input kept, retry offered", async ({ page }) => {
  await login(page);
  await page.getByLabel("Pesan").fill("[timeout] apa itu spread?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(/terlalu lama merespons/).first()).toBeVisible();
  await expect(page.getByLabel("Pesan")).toHaveValue("[timeout] apa itu spread?");
  await expect(page.getByRole("button", { name: "Coba lagi" }).first()).toBeVisible();
});

test("cancel only stops waiting; bounded polling shows the server result without reload", async ({ page }) => {
  await login(page);
  await page.getByLabel("Pesan").fill("[slow] apa itu margin?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await page.getByRole("button", { name: "Batal menunggu" }).click();
  await expect(page.getByText(/Berhenti menunggu/)).toBeVisible();
  await expect(page.getByText("Sedang diproses…")).toBeVisible();
  await expect(page.getByText(/Penjelasan konsep untuk: \[slow\] apa itu margin/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Sedang diproses…")).toHaveCount(0);
});

test("clarification before Guide Me keeps the guide purpose", async ({ page }) => {
  await login(page);
  await page.getByLabel("Pesan").fill("[clarify]");
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  await expect(page.getByLabel("Pertanyaan aktif")).toContainText("Klarifikasi sebelum Guide Me");
  await page.getByLabel("Pesan").fill("candle close");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByLabel("Pertanyaan aktif").getByText("Langkah 1")).toBeVisible();
});

test("PROVIDER_UNCONFIGURED is shown honestly", async ({ page }) => {
  await login(page);
  await page.route("**/turns", (r) =>
    r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "PROVIDER_UNCONFIGURED", message: "x", retryable: false, request_id: "t" }) }),
  );
  await page.getByLabel("Pesan").fill("Apa itu support?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(/Mentor AI belum dikonfigurasi/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Coba lagi" })).toHaveCount(0);
});

test("user B cannot read user A's conversation", async ({ browser }) => {
  const a = await browser.newPage();
  await login(a);
  await expect(a.getByText("Mau mulai dari mana?")).toBeVisible();
  const id = await a.evaluate(() => localStorage.getItem("mentor.conversation"));
  const b = await browser.newPage();
  await login(b, process.env.DEV_USER_B_EMAIL!);
  const res = await b.request.get(`/api/mentor/conversations/${id}`);
  expect(res.status()).toBe(404);
  expect(await res.text()).not.toContain(id!);
});

for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
  test(`layout ${vp.width}x${vp.height}: no horizontal overflow, controls ≥44px`, async ({ page }) => {
    await page.setViewportSize(vp);
    await login(page);
    await expect(page.getByText("Mau mulai dari mana?")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const name of ["Guide Me", "Custom Rules", "Kirim"]) {
      const box = await page.getByRole("button", { name, exact: true }).first().boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByLabel("Pesan")).toBeInViewport({ ratio: 0.5 }).catch(async () => {
      await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
      await expect(page.getByLabel("Pesan")).toBeInViewport();
    });
  });
}
