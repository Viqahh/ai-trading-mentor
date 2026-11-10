import { expect, test, type Page } from "./fixtures";

process.loadEnvFile(".env.local");
const PASSWORD = process.env.DEV_USER_PASSWORD!;

async function login(page: Page, email = process.env.DEV_USER_A_EMAIL!) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  // Await the real initialization request; SSR markup alone does not mean the composer is ready.
  const initialized = page.waitForResponse((r) => r.request().method() === "GET"
    && new URL(r.url()).pathname.startsWith("/api/mentor/conversations/") && r.ok());
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL(/127\.0\.0\.1:3100\/$/);
  await initialized;
  // The login page has the same h1; wait for the workspace itself (URL + mentor panel) so the session cookie exists.
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await expect(page.getByRole("complementary", { name: "Mentor", exact: true })).toBeVisible();
  // SSR visibility is not input readiness: wait for client initialization and any snapshot restore.
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
}
const panel = (page: Page) => page.getByRole("complementary", { name: "Mentor", exact: true });

test("signed-out: pages redirect to login, API returns 401", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  expect((await request.get("/api/mentor/preferences")).status()).toBe(401);
});

test("mutations: cross-origin rejected (403), non-JSON rejected (400), same-origin accepted", async ({ page }) => {
  await login(page);
  const host = new URL(page.url()).origin;
  const evil = await page.request.post("/api/mentor/conversations", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: {} });
  expect(evil.status()).toBe(403);
  const form = await page.request.post("/api/mentor/conversations", { headers: { origin: host, "content-type": "text/plain" }, data: "{}" });
  expect(form.status()).toBe(400);
  const ok = await page.request.post("/api/mentor/conversations", { headers: { origin: host, "content-type": "application/json" }, data: {} });
  expect(ok.status()).toBe(200);
});

test("guide: one question, assessed answer, explain directly; refresh restores history", async ({ page }) => {
  await login(page);
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  const guide = page.getByLabel("Pertanyaan aktif");
  await expect(guide.getByText("Langkah 1")).toBeVisible();
  await expect(guide.locator("p")).toHaveText(/\?$/);
  await page.getByLabel("Pesan").fill("Wick tidak bertahan sampai close");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Tepat", { exact: true })).toBeVisible(); // test double: CORRECT (D-78: only CORRECT advances)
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
  await expect(panel(page).getByRole("button", { name: "Guide Me" })).toBeEnabled(); // conversation created and stored
  await expect(panel(page).getByRole("button", { name: "Explain Chart" })).toBeDisabled(); // disabled without a chart, not only while loading
  const id=await page.evaluate(()=>localStorage.getItem('mentor.conversation'));
  const prefs=await (await page.request.get('/api/mentor/preferences')).json();
  const conv=await (await page.request.get(`/api/mentor/conversations/${id}`)).json();
  const missing=await page.request.post(`/api/mentor/conversations/${id}/turns`,{data:{client_turn_id:crypto.randomUUID(),expected_state_version:conv.state_version,preferences_revision:prefs.revision,action:'EXPLAIN_CHART',message:'',contexts:[]}});
  expect(missing.status()).toBe(200);expect((await missing.json()).status).toBe('NEEDS_CONTEXT');
  await expect(panel(page).getByText("Belajar konsep · tanpa chart").first()).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\blive\b|connected|All systems operational|Mentor enabled/i);
  // TA3: this test server runs with MENTOR_IMAGE_ENABLED=true (production default false → disabled button,
  // upload route FEATURE_UNAVAILABLE, covered in tests/unit/image.test.ts). Enabled here, with the no-analysis-before-Send note.
  await expect(page.getByRole("button", { name: "Upload image" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Upload image" })).toHaveAccessibleDescription(/dianalisis setelah Kirim/);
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
  // toggling always makes the draft dirty, whatever was saved before
  await dialog.getByLabel("Sarankan latihan").click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Buang perubahan yang belum disimpan?")).toBeVisible();
  let puts = 0;
  page.on("request", (r) => void (r.method() === "PUT" && r.url().includes("/api/mentor/preferences") && puts++));
  await dialog.getByRole("button", { name: "Lanjut edit" }).click();
  // regression: "Lanjut edit" must not submit the form
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Simpan" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Simpan" })).toBeFocused(); // UAT U09: focus must not fall to <body>
  expect(puts).toBe(0);
  await dialog.getByLabel("Teknis").check();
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
  await page.waitForTimeout(400); // realistic: the request has reached the server (test provider takes 1.5 s)
  await page.getByRole("button", { name: "Batal menunggu" }).click();
  await expect(page.getByText(/Berhenti menunggu/)).toBeVisible();
  await expect(page.getByText("Sedang diproses…")).toBeVisible();
  await expect(page.getByText(/Penjelasan konsep untuk: \[slow\] apa itu margin/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Sedang diproses…")).toHaveCount(0);
  await expect(page.getByText(/Berhenti menunggu/)).toHaveCount(0); // cancel notice cleared once terminal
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
  await expect(page.getByLabel("Pesan")).toHaveValue("Apa itu support?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(/Mentor AI nyata belum aktif di server ini/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Coba lagi" })).toHaveCount(0);
});

test("user B cannot read user A's conversation", async ({ browser }) => {
  const a = await browser.newPage();
  await login(a);
  await expect(a.getByRole("button", { name: "Guide Me" })).toBeEnabled(); // conversation created and stored
  const id = await a.evaluate(() => localStorage.getItem("mentor.conversation"));
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  const b = await browser.newPage();
  await login(b, process.env.DEV_USER_B_EMAIL!);
  const res = await b.request.get(`/api/mentor/conversations/${id}`);
  expect(res.status()).toBe(404);
  expect(await res.text()).not.toContain(id!);
});

test("?c=<id> opens the owner's existing conversation in a fresh browser (new deployment URL); another user cannot", async ({ browser }) => {
  const a = await browser.newPage();
  await login(a);
  await panel(a).getByRole("button", { name: "Guide Me" }).click();
  await expect(a.getByText("[TEST PROVIDER] Kita mulai panduan tentang candle close.")).toBeVisible();
  const id = await a.evaluate(() => localStorage.getItem("mentor.conversation"));
  const fresh = await (await browser.newContext()).newPage(); // empty localStorage, like another origin
  await login(fresh);
  await fresh.goto(`/?c=${id}`);
  await expect(fresh.getByText("[TEST PROVIDER] Kita mulai panduan tentang candle close.")).toBeVisible();
  expect(await fresh.evaluate(() => localStorage.getItem("mentor.conversation"))).toBe(id);
  const b = await (await browser.newContext()).newPage();
  await login(b, process.env.DEV_USER_B_EMAIL!);
  await b.goto(`/?c=${id}`);
  await expect(panel(b).getByRole("button", { name: "Guide Me" })).toBeEnabled();
  await expect(b.getByText("[TEST PROVIDER] Kita mulai panduan tentang candle close.")).toHaveCount(0);
  expect(await b.evaluate(() => localStorage.getItem("mentor.conversation"))).not.toBe(id);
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

test("U08 regression 390x844: long history, reload while PENDING, long polled answer stays readable inside its scrolling card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (let i = 1; i <= 6; i++) {
    await page.getByLabel("Pesan").fill(`Riwayat ${i}: apa itu support dan resistance pada timeframe berbeda?`);
    await page.getByRole("button", { name: "Kirim" }).click();
    await expect(page.getByText(`Penjelasan konsep untuk: Riwayat ${i}:`)).toBeVisible();
  }
  await page.getByLabel("Pesan").fill("[very-slow][long] jelaskan leverage");
  await page.getByRole("button", { name: "Kirim" }).click();
  await page.waitForTimeout(400); // request reached the server (test provider takes 5 s)
  await page.reload();
  await expect(page.getByText("Sedang diproses…")).toBeVisible();
  // Read earlier history while polling: the app must not jump away from the reader's position.
  await page.evaluate(() => window.scrollTo(0, 0));
  const pageY = await page.evaluate(() => window.scrollY);
  const end = page.getByText(/AKHIR JAWABAN PANJANG/);
  await expect(end).toBeVisible({ timeout: 10_000 }); // PENDING → COMPLETED via polling, turns.length unchanged
  await page.waitForTimeout(300);
  // D-83: page and chat scrolling are independent; a long answer stays inside the chat card.
  expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
  const pane = await page.locator(".conversation").evaluate(c => ({
    height: c.clientHeight, content: c.scrollHeight, font: parseFloat(getComputedStyle(c).fontSize),
  }));
  expect(pane.content).toBeGreaterThan(pane.height);
  expect(pane.height).toBeGreaterThanOrEqual(360);
  expect(pane.height).toBeLessThanOrEqual(600);
  expect(pane.font).toBeGreaterThanOrEqual(17);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(844);
  await end.scrollIntoViewIfNeeded();
  await expect(end).toBeInViewport();
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
});

test("active guide and quota error: chat retains space at 1024x768", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await login(page);
  await page.getByLabel("Pesan").fill("Apa itu support?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Penjelasan konsep untuk: Apa itu support?")).toBeVisible();
  const before = await page.locator(".conversation").boundingBox();
  await openModes(page);
  await panel(page).getByRole("button", { name: "Check My Analysis" }).click(); // choosing a mode closes the panel
  const guide = page.getByLabel("Pertanyaan aktif");
  await expect(guide).toBeVisible();

  // Show the same app quota error as the screenshot, without exhausting a user's daily quota.
  await page.route("**/turns", (r) => r.fulfill({
    status: 429, contentType: "application/json",
    body: JSON.stringify({ code: "RATE_LIMITED", message: "Batas harian pesan mentor tercapai.", retryable: true, request_id: "layout-test" }),
  }));
  await page.getByLabel("Pesan").fill("Saya melihat wick melewati level.");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("Batas harian pesan mentor tercapai.");
  const pane = await page.locator(".conversation").boundingBox();
  const bounds = await panel(page).boundingBox();
  expect(pane!.height).toBeGreaterThanOrEqual(bounds!.height * 0.4);
  expect(Math.abs(pane!.height - before!.height)).toBeLessThanOrEqual(2);
  await expect(page.locator(".conversation").getByLabel("Pertanyaan aktif")).toHaveCount(1);
  await expect(guide.getByRole("button", { name: "Keluar", exact: true })).toBeInViewport();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Kirim" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('TA2 historical chart: explain, refresh, guide binding restore and exit',async({page})=>{
  await login(page);await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await expect(page.locator('.historical-canvas canvas').first()).toBeVisible();
  await panel(page).getByRole('button',{name:'Explain Chart',exact:true}).click();
  await expect(panel(page).getByText('Observasi',{exact:true})).toBeVisible();
  await panel(page).getByText('Bukti chart',{exact:true}).click();await expect(panel(page).getByText(/close: 2281.48455224/)).toBeVisible();
  await page.reload();await expect(page.locator('.historical-canvas canvas').first()).toBeVisible();
  await openModes(page);await panel(page).getByRole('button',{name:'Guide Me',exact:true}).click();
  await expect(page.getByLabel('Pertanyaan aktif')).toBeVisible();await page.getByRole('button',{name:'Belajar tanpa chart'}).click();
  await page.getByLabel('Pesan',{exact:true}).fill('Wick bukan close');await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'snapshot lama'}).first()).toBeVisible();
  let submitted=0,release!:()=>void;
  page.on('request',request=>{if(new URL(request.url()).pathname.endsWith('/turns'))submitted++;});
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/mentor/snapshots/*',async route=>{await wait;await route.continue();});
  await page.getByRole('button',{name:'Pulihkan chart panduan'}).click();
  try {
    await expect(page.getByRole('status').filter({hasText:'Memuat chart'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Kirim',exact:true})).toBeDisabled();
    await page.getByLabel('Pesan',{exact:true}).press('Enter');
    await page.locator('form.composer').evaluate((form:HTMLFormElement)=>form.requestSubmit());
    await expect(page.getByLabel('Pesan',{exact:true})).toHaveValue('Wick bukan close');
    expect(submitted).toBe(0);
  } finally {release();}
  await expect(page.getByRole('button',{name:'Pulihkan chart panduan'})).toHaveCount(0);await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await expect(page.getByText('Langkah 2',{exact:true})).toBeVisible();expect(submitted).toBe(1);await page.getByRole('button',{name:'Keluar',exact:true}).click();
  await expect(page.getByLabel('Pertanyaan aktif')).toHaveCount(0);
});

// Count <p> elements in the chat whose whole text is `text` (bubble follow-ups and the active card).
const shown = (page: Page, text: string) =>
  page.locator(".conversation p").evaluateAll((els, t) => els.filter((e) => e.textContent?.trim() === t).length, text);
/** The Mode menu is a button (aria-expanded), not a plain-text summary (UAT 12 Oct). */
const openModes = async (page: Page) => {
  const b = panel(page).getByRole("button", { name: /Pilih mode/ });
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
};
const freshConversation = async (page: Page) => {
  await page.evaluate(() => localStorage.removeItem("mentor.conversation"));
  await page.reload();
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
};

test("default demo Guide: five distinct questions, automatic completion, refresh and Keluar", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  const card = page.getByLabel("Pertanyaan aktif");
  await panel(page).getByRole("button", { name: "Guide Me", exact: true }).click();
  const questions = new Set<string>();
  for (let step = 1; step <= 5; step++) {
    await expect(card.getByText(`Langkah ${step}`, { exact: true })).toBeVisible();
    questions.add((await card.locator("p").innerText()).trim());
    await page.getByLabel("Pesan").fill("Jawaban demo");
    await page.getByRole("button", { name: "Kirim", exact: true }).click();
  }
  await expect(card).toHaveCount(0);
  await expect(page.getByText(/Panduan demo selesai:/)).toBeVisible();
  expect(questions.size).toBe(5);
  await page.reload();
  await expect(page.getByText(/Panduan demo selesai:/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await openModes(page);
  await panel(page).getByRole("button", { name: "Guide Me", exact: true }).click();
  await expect(card.getByText("Langkah 1", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(card).toHaveCount(0);
});

test("active question shown once: 5-step guide with repeated text, refresh, suspend/resume, failure, explain directly", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  const W = "Menurutmu, apa bedanya wick dan close?";
  const Q = "Langkah berikutnya: kapan breakout perlu ditinjau ulang?"; // explicit repeated-question fixture, not the default preview
  const card = page.getByLabel("Pertanyaan aktif");
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  await expect(card.getByText("Langkah 1")).toBeVisible();
  expect(await shown(page, W)).toBe(1); // card only
  for (let step = 2; step <= 5; step++) {
    await page.getByLabel("Pesan").fill(`[repeat-question] Jawaban langkah ${step - 1}`);
    await page.getByRole("button", { name: "Kirim" }).click();
    await expect(card.getByText(`Langkah ${step}`)).toBeVisible();
    expect(await shown(page, W)).toBe(1); // step-1 bubble is history again
    expect(await shown(page, Q)).toBe(step - 1); // earlier identical follow-ups stay; the active one only in the card
  }
  await expect(card.locator("p")).toHaveText(Q);
  await page.reload();
  await expect(card.getByText("Langkah 5")).toBeVisible();
  expect(await shown(page, Q)).toBe(4);

  // Off-topic question suspends the guide: no active card, the step-5 follow-up is visible again.
  await page.getByLabel("Pesan").fill("Pertanyaan lain: apa itu spread?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByRole("button", { name: "Lanjutkan panduan (langkah 5)" })).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await shown(page, Q)).toBe(4);
  await page.getByRole("button", { name: "Lanjutkan panduan (langkah 5)" }).click();
  await expect(card.getByText("Langkah 5")).toBeVisible();
  expect(await shown(page, Q)).toBe(5); // 4 historical (incl. original step 5) + card; the resume bubble is hidden

  // Provider failure keeps the pending question and its single display.
  await page.getByLabel("Pesan").fill("[timeout] jawaban");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(/terlalu lama merespons/).first()).toBeVisible();
  await expect(card.getByText("Langkah 5")).toBeVisible();
  expect(await shown(page, Q)).toBe(5);

  await card.getByRole("button", { name: "Jelaskan saja" }).click();
  await expect(card).toHaveCount(0);
  expect(await shown(page, Q)).toBe(5); // all historical follow-ups, including the resume turn's
  await page.reload();
  await expect(page.getByText("Penjelasan langsung: close adalah harga terakhir periode candle.", { exact: false }).first()).toBeVisible();
  expect(await shown(page, Q)).toBe(5);
});

test("active question shown once: practice + exit, check, clarification", async ({ page }) => {
  await login(page);
  const card = page.getByLabel("Pertanyaan aktif");

  await freshConversation(page);
  const P = "Jika close kembali di bawah area, apa artinya untuk ide breakout?";
  await panel(page).getByRole("button", { name: "Practice" }).click();
  await expect(card.locator("p")).toHaveText(P);
  expect(await shown(page, P)).toBe(1);
  await card.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(await shown(page, P)).toBe(1); // back in history once the card is gone

  await freshConversation(page);
  const C = "Tuliskan analisismu: apa yang kamu lihat, kesimpulanmu, dan kondisi apa yang akan membuat kesimpulan itu salah?";
  await panel(page).getByRole("button", { name: "Check My Analysis" }).click();
  await expect(card.locator("p")).toHaveText(C);
  expect(await shown(page, C)).toBe(1);
  await page.reload();
  await expect(card.locator("p")).toHaveText(C);
  expect(await shown(page, C)).toBe(1);
  await page.getByLabel("Pesan").fill("Harga di atas support, saya pikir naik; salah bila close di bawah support.");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Sebagian tepat", { exact: true })).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await shown(page, C)).toBe(1);

  await freshConversation(page);
  const T = "Topik apa yang ingin kamu pelajari?";
  await page.getByLabel("Pesan").fill("[clarify]");
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  await expect(card).toContainText("Klarifikasi sebelum Guide Me");
  expect(await shown(page, T)).toBe(1);
  await page.getByLabel("Pesan").fill("candle close");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(card.getByText("Langkah 1")).toBeVisible();
  expect(await shown(page, T)).toBe(1); // clarification bubble back in history
  expect(await shown(page, "Menurutmu, apa bedanya wick dan close?")).toBe(1);
});

// D-54: answering the Check question (composer ASK or the Check button) must not leave it as a resumable "guide".
const checkButton = async (page: Page) => {
  await openModes(page);
  await panel(page).locator("#mode-panel").getByRole("button", { name: "Check My Analysis" }).click();
};
const reasoning = "Menurutku support pasti bertahan karena pernah mantul.";

test("Check completed without an earlier guide offers no 'Lanjutkan panduan' (button and composer paths)", async ({ page }) => {
  await login(page);
  const card = page.getByLabel("Pertanyaan aktif");
  for (const via of ["button", "composer"] as const) {
    await freshConversation(page);
    await panel(page).getByRole("button", { name: "Check My Analysis" }).click();
    await expect(card).toContainText("Tuliskan analisismu");
    await page.getByLabel("Pesan").fill(reasoning);
    if (via === "button") await checkButton(page);
    else await page.getByRole("button", { name: "Kirim" }).click();
    await expect(page.getByText("Sebagian tepat", { exact: true })).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Lanjutkan panduan/ })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Sebagian tepat", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Lanjutkan panduan/ })).toHaveCount(0);
  }
});

test("Check during a Guide keeps the Guide resumable after the Check is answered with the Check button", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  const card = page.getByLabel("Pertanyaan aktif");
  await panel(page).getByRole("button", { name: "Guide Me" }).click();
  await expect(card.getByText("Langkah 1")).toBeVisible();
  const guideQuestion = (await card.locator("p").first().textContent())!;
  await checkButton(page); // empty draft: deterministic Check prompt, Guide suspended
  await expect(card).toContainText("Tuliskan analisismu");
  await page.getByLabel("Pesan").fill(reasoning);
  await checkButton(page);
  await expect(page.getByText("Sebagian tepat", { exact: true })).toBeVisible();
  const resume = page.getByRole("button", { name: "Lanjutkan panduan (langkah 1)" });
  await expect(resume).toBeVisible();
  await page.reload();
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(card.getByText("Langkah 1")).toBeVisible();
  await expect(card.locator("p").first()).toHaveText(guideQuestion);
  await expect(page.getByRole("button", { name: /Lanjutkan panduan/ })).toHaveCount(0);
});

test("TA3 upload API (no UI yet): origin/type rules, DRAFT, private content, delete", async ({ page }) => {
  const sharp = (await import("sharp")).default;
  await login(page);
  const host = new URL(page.url()).origin;
  const conv = await (await page.request.post("/api/mentor/conversations", { headers: { origin: host, "content-type": "application/json" }, data: {} })).json();
  const url = `/api/mentor/conversations/${conv.conversation_id}/attachments`;
  const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: "#246" } }).png().toBuffer();
  expect((await page.request.post(url, { headers: { origin: "https://evil.example", "content-type": "image/png" }, data: png })).status()).toBe(403);
  expect((await page.request.post(url, { headers: { origin: host, "content-type": "text/plain" }, data: png })).status()).toBe(415);
  expect((await page.request.post(url, { headers: { origin: host, "content-type": "image/jpeg" }, data: png })).status()).toBe(415);
  const up = await page.request.post(url, { headers: { origin: host, "content-type": "image/png" }, data: png });
  expect(up.status()).toBe(200);
  const draft = await up.json();
  expect(draft).toMatchObject({ status: "DRAFT", mime: "image/png", width: 30, height: 20 });
  const content = await page.request.get(`/api/mentor/attachments/${draft.attachment_id}/content`);
  expect(content.headers()["content-type"]).toBe("image/png");
  expect(content.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await content.body()).subarray(1, 4).toString()).toBe("PNG");
  const del = await page.request.delete(`/api/mentor/attachments/${draft.attachment_id}`, { headers: { origin: host } });
  expect(await del.json()).toEqual({ deleted: true, status: "REMOVED" });
  expect((await page.request.get(`/api/mentor/attachments/${draft.attachment_id}/content`)).status()).toBe(404);
});

// ---------------------------------------------------------------- TA3 image UI (test provider: mechanics only, not Gemini quality)
const imagePng = async (seed = 40) => (await import("sharp")).default({ create: { width: 160, height: 90, channels: 3, background: { r: seed, g: 70, b: 110 } } }).png().toBuffer();
/** D-66: the REVIEWED test image — since the real-image MVP the only image whose price labels can be confirmed. */
const clearPng = async () => (await import("node:fs")).readFileSync("fixtures/ta3/clear.png");
const pickFile = async (page: Page, buffer: Buffer, name = "chart.png", mimeType = "image/png") =>
  page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });

test("TA3 image: keyboard upload → preview → remove → drag-drop → send; no analysis before Send; refresh restores; expired is marked", async ({ page }) => {
  await login(page);
  const turnPosts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/turns")) turnPosts.push(r.postData() ?? ""); });
  // Keyboard path: focus the button, Enter opens the file chooser.
  const uploadBtn = page.getByRole("button", { name: "Upload image" });
  await expect(uploadBtn).toBeEnabled();
  const chooser = page.waitForEvent("filechooser");
  await uploadBtn.press("Enter"); // focus and activate the same control, without a page-global focus gap
  await (await chooser).setFiles({ name: "chart.png", mimeType: "image/png", buffer: await imagePng() });
  await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
  await expect(page.getByText("Belum dianalisis")).toBeVisible();
  await expect(page.getByText(/160×90px/)).toBeVisible();
  await expect(page.getByText("Uploaded image · belum dikirim")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hapus gambar" })).toBeFocused();
  expect(turnPosts).toHaveLength(0); // upload only stores a draft

  // D-93 zoom before Send: native modal, Escape closes, focus returns; nothing is uploaded or analysed.
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") posts.push(r.url()); });
  const zoomDraft = page.getByRole("button", { name: "Perbesar pratinjau gambar" });
  await zoomDraft.click();
  const zoom = page.getByRole("dialog", { name: "Pratinjau gambar chart yang diunggah" });
  await expect(zoom).toBeVisible();
  await expect(zoom.getByRole("button", { name: "Tutup" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(zoom).toBeHidden();
  await expect(zoomDraft).toBeFocused();
  expect(posts).toEqual([]);

  await page.getByRole("button", { name: "Hapus gambar" }).click();
  await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload image" })).toBeFocused();

  // Drag-drop path; Send is disabled while the upload runs.
  await page.route("**/attachments", async (r) => { await new Promise((res) => setTimeout(res, 800)); await r.continue(); });
  await page.getByLabel("Pesan").fill("Apa yang terlihat di chart ini?");
  const b64 = (await imagePng(90)).toString("base64");
  const dt = await page.evaluateHandle((data) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "drop.png", { type: "image/png" }));
    return d;
  }, b64);
  await page.locator("form.composer").dispatchEvent("drop", { dataTransfer: dt });
  await expect(page.getByText("Mengunggah gambar…")).toBeVisible();
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled();
  await expect(page.getByText("Belum dianalisis")).toBeVisible();
  await page.unroute("**/attachments");
  expect(turnPosts).toHaveLength(0);

  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  expect(JSON.parse(turnPosts[0]).contexts[0]).toMatchObject({ source_type: "UPLOADED_IMAGE", user_symbol: null });
  await expect(page.getByText("Uploaded image · bukan data live").first()).toBeVisible();
  await page.getByRole("button", { name: "Detail gambar" }).click();
  await expect(page.getByText(/symbol tidak diketahui · timeframe tidak diketahui/)).toBeVisible();
  await expect(page.getByText("Terbaca di gambar (belum dikonfirmasi): BTCUSDT · 1h")).toBeVisible();
  await expect(page.getByAltText("Gambar chart yang dikirim")).toBeVisible();
  // D-93 zoom after Send: the close button and Escape both return focus; no POST (no re-upload, no model call).
  const sentPosts = posts.length;
  const zoomSent = page.getByRole("button", { name: "Perbesar gambar riwayat" });
  await zoomSent.click();
  const big = page.getByRole("dialog", { name: "Gambar chart yang dikirim" });
  await expect(big.locator("img")).toBeVisible();
  await big.getByRole("button", { name: "Tutup" }).click();
  await expect(big).toBeHidden();
  await expect(zoomSent).toBeFocused();
  expect(posts.length).toBe(sentPosts);

  await page.reload();
  await expect(page.getByAltText("Gambar chart yang dikirim")).toBeVisible();
  await expect(page.getByAltText("Gambar chart yang sedang dipakai")).toBeVisible();
  await expect(page.getByRole("button", { name: /Periksa label \(2\)/ })).toBeVisible(); // D-66: synthetic upload → symbol/timeframe only

  // Expired image: history stays readable and is clearly labelled.
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const conv = await page.evaluate(() => localStorage.getItem("mentor.conversation"));
  await admin.from("mentor_attachments").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("conversation_id", conv!);
  await page.reload();
  await expect(page.getByText("Gambar kedaluwarsa · tidak bisa dianalisis lagi").first()).toBeVisible();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
});

test("TA3 image: confirm a label, metadata conflict → resolution (survives refresh), upload and provider failures", async ({ page }) => {
  await login(page);
  await pickFile(page, await clearPng());
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();

  // Confirmation: observation_id + label_ids of the reading in use.
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  await page.getByLabel("Pesan").fill("Bagaimana sumbu harganya?");
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/turns"));
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(JSON.parse((await sent).postData()!).contexts[0].confirmed).toMatchObject({ label_ids: ["lbl-3"], observation_id: expect.any(String) });
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi.")).toBeVisible();
  await page.getByText("Bukti gambar").last().click();
  await expect(page.getByText("64,250.5 · label dikonfirmasi user")).toBeVisible();
  // D-61 audit: the cited observation stays as qualitative evidence, its unlabelled price estimates never show.
  await expect(page.getByText("Candle terakhir lebih tinggi dari candle sebelumnya, naik dari sekitar [angka tanpa label] ke sekitar [angka tanpa label]. · pembacaan gambar").last()).toBeVisible();
  await expect(page.getByText(/64,100|64,300/)).toHaveCount(0);

  // Upload failures: client-side type check and server-side decode error, no draft created.
  await pickFile(page, Buffer.from("GIF89a"), "x.gif", "image/gif");
  await expect(page.getByRole("alert").filter({ hasText: "Hanya gambar JPEG, PNG atau WebP" })).toBeVisible();
  await pickFile(page, Buffer.concat([(await imagePng()).subarray(0, 40), Buffer.alloc(300, 7)]), "broken.png");
  await expect(page.getByRole("alert").filter({ hasText: "Gambar tidak dapat dibaca" })).toBeVisible();
  await expect(page.getByText("Belum dianalisis")).toHaveCount(0);

  // Conflict: claim ETHUSDT vs label BTCUSDT → METADATA; composer locked; refresh keeps the question.
  await pickFile(page, await imagePng(200));
  await page.getByLabel("Symbol (opsional)").fill("ETHUSDT");
  await page.getByLabel("Pesan").fill("Jelaskan chart ini");
  await page.getByRole("button", { name: "Kirim" }).click();
  const card = page.getByRole("group", { name: "Konflik metadata gambar" });
  await expect(card.getByText("Label gambar terbaca BTCUSDT, kamu menulis ETHUSDT. Mana yang benar?")).toBeVisible();
  await expect(page.getByLabel("Pesan")).toBeDisabled();
  await page.reload();
  await expect(card).toBeVisible();
  await expect(page.getByLabel("Pesan")).toBeDisabled();
  await card.getByRole("radio", { name: "Pakai label gambar (BTCUSDT)" }).check();
  await card.getByRole("button", { name: "Kirim pilihan" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(/Metadata: symbol BTCUSDT \(label gambar, dipilih user\)/)).toBeVisible();
  await page.getByRole("button", { name: "Detail gambar" }).click();
  await expect(page.getByText(/symbol BTCUSDT \(label dikonfirmasi\)/)).toBeVisible();
  await expect(page.getByLabel("Pesan")).toBeEnabled();

  // Provider failure on an image turn: controlled error with a retry that keeps the bound input.
  await page.getByLabel("Pesan").fill("[timeout] apa ini?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText(ERROR_TIMEOUT).first()).toBeVisible();
  const retry = page.waitForResponse((r) => r.url().endsWith("/turns") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Coba lagi" }).first().click();
  expect((await (await retry).json()).code).toBe("PROVIDER_TIMEOUT"); // second attempt ran (no IDEMPOTENCY_CONFLICT)
});
const ERROR_TIMEOUT = "Mentor terlalu lama merespons. Pesanmu tetap tersimpan; coba lagi.";

test("TA3 image: reload mid-turn → bounded polling shows the image answer; 390x844 layout stays usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await pickFile(page, await imagePng(150));
  await expect(page.getByText("Belum dianalisis")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const name of ["Hapus gambar", "Kirim", "Ganti gambar"]) expect((await page.getByRole("button", { name, exact: true }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
  await expect(page.getByLabel("Symbol (opsional)")).toBeVisible();
  await page.getByLabel("Pesan").fill("[very-slow] jelaskan");
  await page.getByRole("button", { name: "Kirim" }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByText("Sedang diproses…")).toBeVisible();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible({ timeout: 15_000 });
  // D-83: a restored image answer stays inside the chat card; page scroll reaches its composer.
  const reading = await page.locator(".conversation").evaluate(e => ({ height: e.clientHeight, content: e.scrollHeight, font: parseFloat(getComputedStyle(e).fontSize) }));
  expect(reading.height).toBeGreaterThanOrEqual(360);
  expect(reading.height).toBeLessThanOrEqual(600);
  expect(reading.font).toBeGreaterThanOrEqual(17);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

// ---------------------------------------------------------------- TA3 review 5160433: retry input after refresh, METADATA question once
const turnPost = (page: Page) => page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/turns"));
const sentBody = (r: import("@playwright/test").Request) => JSON.parse(r.postData()!);

test("TA3 retry after refresh resends the stored input: confirmed labels and the RESOLVE choice", async ({ page }) => {
  await login(page);
  await pickFile(page, await clearPng());
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();

  // Confirmed labels → provider fails → refresh → retry is attempt 2 with identical input (no IDEMPOTENCY_CONFLICT).
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  await page.getByRole("checkbox", { name: /BTCUSDT/ }).check();
  await page.getByLabel("Pesan").fill("[timeout] sumbu harga?");
  const first = turnPost(page);
  await page.getByRole("button", { name: "Kirim" }).click();
  const original = sentBody(await first);
  expect(original.contexts[0].confirmed.label_ids).toEqual(["lbl-3", "lbl-1"]);
  await expect(page.getByText(ERROR_TIMEOUT).first()).toBeVisible();
  await page.reload();
  const again = turnPost(page);
  const res = page.waitForResponse((r) => r.url().endsWith("/turns") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Coba lagi" }).click();
  const retried = sentBody(await again);
  expect([retried.client_turn_id, retried.message, retried.contexts]).toEqual([original.client_turn_id, original.message, original.contexts]);
  expect((await (await res).json()).code).toBe("PROVIDER_TIMEOUT"); // attempt 2 ran (the test provider always times out on [timeout])
  await expect(page.getByRole("button", { name: "Coba lagi" })).toHaveCount(0); // 2 attempts used

  // RESOLVE fails → refresh → retry keeps the original choice.
  await pickFile(page, await imagePng(77));
  await page.getByLabel("Symbol (opsional)").fill("ETHUSDT");
  await page.getByLabel("Pesan").fill("[timeout] jelaskan");
  await page.getByRole("button", { name: "Kirim" }).click();
  const card = page.getByRole("group", { name: "Konflik metadata gambar" });
  await card.getByRole("radio", { name: "Pakai klaimku (ETHUSDT)" }).check();
  const resolvePost = turnPost(page);
  await card.getByRole("button", { name: "Kirim pilihan" }).click();
  const resolveBody = sentBody(await resolvePost);
  expect(resolveBody.resolution.choices).toEqual([{ field: "symbol", choice: "CLAIM" }]);
  await expect(page.getByText(ERROR_TIMEOUT).first()).toBeVisible();
  await page.reload();
  const resolveRetry = turnPost(page);
  await page.getByRole("button", { name: "Coba lagi" }).click();
  const r2 = sentBody(await resolveRetry);
  expect([r2.client_turn_id, r2.action, r2.resolution, r2.contexts]).toEqual([resolveBody.client_turn_id, "RESOLVE_IMAGE_METADATA", resolveBody.resolution, resolveBody.contexts]);
});

test("TA3 METADATA question appears once while the card is active (also after refresh); history stays complete after resolution", async ({ page }) => {
  const Q = "Label gambar terbaca BTCUSDT, kamu menulis ETHUSDT. Mana yang benar?";
  await login(page);
  await pickFile(page, await imagePng(120));
  await page.getByLabel("Symbol (opsional)").fill("ETHUSDT");
  await page.getByLabel("Pesan").fill("Jelaskan chart ini");
  await page.getByRole("button", { name: "Kirim" }).click();
  const card = page.getByRole("group", { name: "Konflik metadata gambar" });
  await expect(card.getByText(Q)).toBeVisible();
  await expect(page.getByText(Q)).toHaveCount(1);
  await page.reload();
  await expect(card.getByText(Q)).toBeVisible();
  await expect(page.getByText(Q)).toHaveCount(1);
  await card.getByRole("radio", { name: "Tidak tahu" }).check();
  await card.getByRole("button", { name: "Kirim pilihan" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(Q)).toHaveCount(1); // the original turn's follow_up is visible again in history
});

test("TA3 390x844: with 30 readable labels open, the chat pane and the input stay reachable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await pickFile(page, await clearPng());
  await page.getByLabel("Pesan").fill("Apa ini?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByRole("button", { name: /Periksa label \(3\)/ })).toBeVisible();
  // Max-size reading (30 labels) injected into the GET response; the backend contract allows up to 30.
  await page.route(/\/api\/mentor\/conversations\/[^/]+\?/, async (r) => {
    const res = await r.fetch();
    const j = await res.json();
    for (const i of j.images) for (const o of i.observations)
      o.payload.readable_labels = Array.from({ length: 30 }, (_, k) => ({ id: `lbl-${k + 1}`, text: `${60000 + k * 10}.5`, kind: "PRICE_AXIS", region: null }));
    await r.fulfill({ response: res, json: j });
  });
  await page.reload();
  await page.getByRole("button", { name: /Periksa label \(30\)/ }).click();
  await expect(page.getByRole("checkbox", { name: /60290\.5/ })).toBeAttached();
  const m = await page.evaluate(() => {
    const panel = document.querySelector(".panel")!.getBoundingClientRect();
    const conv = document.querySelector(".conversation")!.getBoundingClientRect();
    const input = document.querySelector("#composer")!.getBoundingClientRect();
    return { conv: conv.height, inside: input.top >= panel.top && input.bottom <= panel.bottom, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  expect(m.conv).toBeGreaterThanOrEqual(100);
  expect([m.inside, m.overflowX]).toEqual([true, false]);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  await page.getByLabel("Pesan").fill("masih bisa diketik");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeEnabled();
});

// ---------------------------------------------------------------- owner mini-UAT 12 Oct 2026: confirmation state + discoverable controls
test("UAT: a sent confirmation stays in force (follow-up, refresh), an empty send clears it, a new image does not inherit it", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  await pickFile(page, await clearPng());
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  const status = page.locator(".image-status [role=status]");
  const ask = async (m: string) => {
    const req = turnPost(page);
    await page.getByLabel("Pesan").fill(m);
    await page.getByRole("button", { name: "Kirim" }).click();
    const body = sentBody(await req);
    await expect(page.getByText(m)).toBeVisible();
    await expect(page.getByRole("button", { name: "Batal menunggu" })).toHaveCount(0);
    return body.contexts[0].confirmed;
  };
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  await expect(status).toHaveText("Label belum dikonfirmasi · pilihan belum dikirim"); // chosen, not yet a fact
  expect(await ask("Bagaimana sumbu harganya?")).toMatchObject({ label_ids: ["lbl-3"] });
  await expect(status).toHaveText("1 label dikonfirmasi");
  await expect(page.getByText("[TEST PROVIDER] Penjelasan memakai label gambar yang kamu konfirmasi; label lain belum dikonfirmasi.")).toBeVisible();
  await expect(page.locator("#image-labels")).toHaveCount(0); // panels collapse after a send; the answer gets the room
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await expect(page.getByRole("checkbox", { name: /64,250\.5 · PRICE_AXIS · dikonfirmasi/ })).toBeChecked();
  expect(await ask("Lanjut tanpa mengubah centang")).toMatchObject({ label_ids: ["lbl-3"] }); // follow-up keeps it
  await page.reload();
  await expect(status).toHaveText("1 label dikonfirmasi"); // restored from the stored request
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).uncheck();
  await expect(status).toHaveText("1 label dikonfirmasi · pilihan belum dikirim");
  expect(await ask("Lepas konfirmasi")).toBeNull(); // a deliberate empty choice clears it
  await expect(status).toHaveText("Label belum dikonfirmasi");
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  expect(await ask("Konfirmasi lagi")).toMatchObject({ label_ids: ["lbl-3"] });
  // A new image starts unconfirmed; its first message carries no old label.
  await pickFile(page, await imagePng(92));
  const first = turnPost(page);
  await page.getByLabel("Pesan").fill("Gambar baru");
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(sentBody(await first).contexts[0].confirmed).toBeNull();
  await expect(status).toHaveText("Label belum dikonfirmasi");
  expect(await ask("Pertanyaan gambar baru")).toBeNull();
});

test("UAT: Mode, Detail gambar and Periksa label are visible operable controls; the chat keeps room at 1024x768 and 390x844", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await login(page);
  await freshConversation(page);
  await pickFile(page, await imagePng(93));
  await page.getByLabel("Pesan").fill("Apa ini?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  for (const name of [/Pilih mode/, "Detail gambar", /Periksa label \(2\)/]) { // D-66: synthetic upload → symbol/timeframe + qualitative note in the panel
    const b = panel(page).getByRole("button", { name });
    await expect(b).toBeVisible();
    await expect(b).toHaveAttribute("aria-expanded", "false");
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await b.focus();
    await page.keyboard.press("Enter"); // keyboard operable
    await expect(b).toHaveAttribute("aria-expanded", "true");
    const c = await b.getAttribute("aria-controls");
    await expect(page.locator(`#${c}`)).toBeVisible();
    expect((await box(".conversation")).height, String(name)).toBeGreaterThanOrEqual(100); // one panel open at a time
    await page.keyboard.press("Space");
    await expect(b).toHaveAttribute("aria-expanded", "false");
  }
  // Resting layout: the chat is the largest region of the panel; Kirim shares the row with Upload/Mode.
  const conv = await box(".conversation");
  const composer = await box(".composer");
  expect(conv.height).toBeGreaterThan(composer.height);
  expect((await panel(page).getByRole("button", { name: "Kirim" }).boundingBox())!.y).toBeCloseTo((await panel(page).getByRole("button", { name: "Upload image" }).boundingBox())!.y, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await panel(page).getByRole("button", { name: /Periksa label \(2\)/ }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByLabel("Pesan").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Pesan")).toBeInViewport();
  // Internal roadmap labels (TA4) are not shown to users.
  await expect(panel(page).getByText(/TA4/)).toHaveCount(0);
});

// ---------------------------------------------------------------- Codex review c1a6c29: two confirmation guards
const sendImageTurn = async (page: Page) => {
  await login(page);
  await freshConversation(page);
  await pickFile(page, await clearPng());
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
};

test("guard: after CONTEXT_CHANGED the rejected stored confirmation is not re-selected; the next send carries none", async ({ page }) => {
  await sendImageTurn(page);
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  await page.getByLabel("Pesan").fill("Pakai label ini");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.locator(".image-status [role=status]")).toHaveText("1 label dikonfirmasi");
  // The server rejects the next send's labels (reading changed server-side); GET stays unchanged.
  await page.route("**/turns", (r) => r.request().method() === "POST"
    ? r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "CONTEXT_CHANGED", message: "x", retryable: false }) })
    : r.fallback());
  const rejected = turnPost(page);
  await page.getByLabel("Pesan").fill("Lanjut");
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(sentBody(await rejected).contexts[0].confirmed).toMatchObject({ label_ids: ["lbl-3"] });
  await expect(page.getByText("Label yang dipilih berasal dari pembacaan gambar lama")).toBeVisible();
  await page.unroute("**/turns");
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await expect(page.getByRole("checkbox", { name: /64,250\.5/ })).not.toBeChecked();
  const next = turnPost(page);
  await page.getByLabel("Pesan").fill("Pertanyaan berikutnya");
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(sentBody(await next).contexts[0].confirmed).toBeNull();
});

test("guard: an unsent choice made on one reading is not applied to a new reading with the same label id", async ({ page }) => {
  await sendImageTurn(page);
  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check(); // unsent choice on the current reading
  // A failed send reloads the conversation; GET now shows a new reading whose lbl-3 has another value.
  await page.route(/\/api\/mentor\/conversations\/[^/]+\?/, async (r) => {
    const res = await r.fetch();
    const j = await res.json();
    const NEW = "00000000-0000-4000-8000-0000000000aa";
    for (const i of j.images) i.observations.push({ id: NEW, payload: { ...i.observations[0].payload,
      readable_labels: i.observations[0].payload.readable_labels.map((l: { id: string; text: string }) => (l.id === "lbl-3" ? { ...l, text: "99,999.0" } : l)) } });
    const last = [...j.turns].reverse().find((t: { envelope?: { image?: unknown } }) => t.envelope?.image);
    last.envelope.image.observation_id = NEW;
    await r.fulfill({ response: res, json: j });
  });
  await page.route("**/turns", (r) => r.request().method() === "POST"
    ? r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "PROVIDER_UNAVAILABLE", message: "x", retryable: true }) })
    : r.fallback());
  await page.getByLabel("Pesan").fill("Gagal dulu");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Mentor sedang tidak tersedia.")).toBeVisible();
  await page.unroute("**/turns");
  const labelsBtn = page.getByRole("button", { name: /Periksa label \(3\)/ });
  if ((await labelsBtn.getAttribute("aria-expanded")) !== "true") await labelsBtn.click(); // a failed send keeps the panel open
  await expect(page.getByRole("checkbox", { name: /99,999\.0/ })).not.toBeChecked(); // the old choice does not follow
  const next = turnPost(page);
  await page.getByLabel("Pesan").fill("Pertanyaan pada pembacaan baru");
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(sentBody(await next).contexts[0].confirmed).toBeNull();
});

// D-61 preview recovery: the UI offers only what the live permit allows (cookie = the permit's answer, test provider only),
// and a signed-out link returns to the requested conversation after login.
test("live test UI: signed-out ?c link → login → test conversation → confirm label → send → refresh; nothing else offered", async ({ browser }) => {
  const setup = await browser.newPage();
  await login(setup);
  await pickFile(setup, await clearPng());
  await setup.getByLabel("Pesan").fill("Apa yang terlihat?");
  await setup.getByRole("button", { name: "Kirim" }).click();
  await expect(setup.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  const testConv = (await setup.evaluate(() => localStorage.getItem("mentor.conversation")))!;

  const ctx = await browser.newContext(); // another origin's storage: nothing remembered
  await ctx.addCookies([{ name: "mentor_test_live_access", value: JSON.stringify({ flows: ["CONFIRM"], conversationId: testConv, reason: "Uji AI nyata preview untuk pertanyaan teks tidak (lagi) diizinkan." }), url: "http://127.0.0.1:3100" }]);
  const page = await ctx.newPage();
  await page.goto(`/?c=${testConv}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(new RegExp(`/\\?c=${testConv}$`)); // one link, no second visit
  const card = page.getByRole("status", { name: "Status uji AI nyata" });
  await expect(card.getByText("Uji konfirmasi label")).toBeVisible();
  await expect(card.getByText(/Buka Periksa label, centang label harga/)).toBeVisible();
  await expect(card).not.toContainText(/CLOUD-PREVIEW|CONFIRM#|IMAGE#|TEXT#/);
  await expect(page.getByRole("button", { name: "Upload image" })).toBeDisabled();
  await page.getByLabel("Pesan").fill("apa maksudnya ini?");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled(); // no label chosen = a new image analysis, not permitted

  await page.getByRole("button", { name: /Periksa label \(3\)/ }).click();
  await page.getByRole("checkbox", { name: /64,250\.5/ }).check();
  await expect(card.getByText(/Label dipilih/)).toBeVisible();
  await page.getByLabel("Pesan").fill("apa maksudnya price tag itu?");
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/turns"));
  await page.getByRole("button", { name: "Kirim" }).click();
  expect(JSON.parse((await sent).postData()!).contexts[0].confirmed).toMatchObject({ label_ids: ["lbl-3"] });
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("apa maksudnya price tag itu?")).toBeVisible();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mentor.conversation"))).toBe(testConv);

  // Remembered conversation is another one: the card offers the test conversation (no upload / text path).
  await page.evaluate(() => localStorage.setItem("mentor.conversation", "00000000-0000-4000-8000-000000000000"));
  await page.goto("/");
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi.")).toBeVisible(); // bound conversation wins
  // No permit left: an honest reason, nothing sendable.
  await ctx.addCookies([{ name: "mentor_test_live_access", value: JSON.stringify({ flows: [], conversationId: testConv, reason: "Jatah uji AI nyata untuk konfirmasi label gambar sudah habis." }), url: "http://127.0.0.1:3100" }]);
  await page.reload();
  await expect(card.getByText(/Uji AI nyata sedang tidak tersedia: Jatah uji AI nyata untuk konfirmasi label gambar sudah habis/)).toBeVisible();
  await page.getByLabel("Pesan").fill("apa maksudnya ini?");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled();
});

test("login returns only to a same-origin path (no open redirect)", async ({ page }) => {
  for (const next of ["//evil.example/x", "/\\evil.example", "https://evil.example"]) {
    await page.context().clearCookies();
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await page.getByLabel("Email").fill(process.env.DEV_USER_A_EMAIL!);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  }
});

test("trial UI: available flows and shared remaining allowance shown; another image is not offered for analysis; text still goes", async ({ browser }) => {
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "mentor_test_live_access", url: "http://127.0.0.1:3100", value: JSON.stringify({ flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: null,
    reason: null, left: { http: 26, generations: 13, usd: 0.15 }, imageSha256s: ["0".repeat(64)] }) }]);
  const page = await ctx.newPage();
  await login(page);
  const card = page.getByRole("status", { name: "Status uji AI nyata" });
  await expect(card).toContainText("Tersedia: pertanyaan teks, analisis gambar baru, konfirmasi label gambar. Sisa jatah bersama: 26 request API · 13 panggilan model · USD 0.1500.");
  await expect(card).not.toContainText(/CLOUD-PREVIEW|#\d/);
  await pickFile(page, await imagePng(12)); // not the approved test image
  await page.getByLabel("Pesan").fill("apa maksudnya ini?");
  await expect(card.getByText(/hanya menganalisis gambar uji clear\.png/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled();
  await page.getByRole("button", { name: "Hapus gambar" }).click();
  await expect(page.getByRole("button", { name: "Kirim" })).toBeEnabled();
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("apa maksudnya ini?").first()).toBeVisible();
  await expect(page.locator(".msg.ai").last()).toContainText("[TEST PROVIDER]");
});

test("pilot: consent card → agree → permissions update without reload; remaining allowance refreshes after a send; test image download", async ({ browser }) => {
  const ctx = await browser.newContext();
  const access = (o: object) => ctx.addCookies([{ name: "mentor_test_live_access", url: "http://127.0.0.1:3100", value: JSON.stringify(o) }]);
  await access({ flows: [], conversationId: null, reason: "Setujui ketentuan pilot dulu sebelum memakai AI nyata.", consentRequired: true });
  const page = await ctx.newPage();
  await login(page);
  const card = page.getByRole("status", { name: "Status uji AI nyata" });
  await expect(card.getByText("Ketentuan pilot", { exact: true })).toBeVisible();
  await expect(card).toContainText("bukan saran investasi");
  await page.getByLabel("Pesan").fill("apa itu support?");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled();
  const agreed = { flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: null, reason: null, left: { http: 30, generations: 15, usd: 0.15 }, imageSha256s: ["0".repeat(64)] };
  await page.route("**/api/mentor/live", (r) => (r.request().method() === "POST" ? r.fulfill({ json: agreed }) : r.fallback()));
  await access(agreed); // what the server answers from now on
  await card.getByRole("button", { name: "Saya setuju dengan ketentuan pilot" }).click();
  await expect(card).toContainText("Sisa jatah bersama: 30 request API · 15 panggilan model · USD 0.1500.");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeEnabled();

  const png = await page.request.get("/api/mentor/live/test-image");
  expect([png.status(), png.headers()["content-type"]]).toEqual([200, "image/png"]);
  await expect(card.getByRole("link", { name: "Unduh gambar uji (clear.png)" })).toHaveAttribute("href", "/api/mentor/live/test-image");

  await access({ ...agreed, left: { http: 28, generations: 14, usd: 0.1486 } }); // the server's count after this send
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.locator(".msg.ai").last()).toContainText("[TEST PROVIDER]");
  await expect(card).toContainText("Sisa jatah bersama: 28 request API · 14 panggilan model · USD 0.1486."); // no reload
});

// ---------------------------------------------------------------- D-66 real-image MVP: any image but the reviewed test image
test("D-66: a non-reviewed image offers no price label to confirm, says why, still allows symbol/timeframe; a forged price confirmation is refused by the server", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  await pickFile(page, await imagePng(77));
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  await page.getByRole("button", { name: /Periksa label \(2\)/ }).click();
  await expect(page.getByRole("note").filter({ hasText: /hanya pembacaan dan tidak dipakai sebagai harga/ })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /64,250\.5/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /BTCUSDT/ })).toBeVisible();
  // a client that sends the price label anyway (old checkbox, forged request) is refused before any claim
  await page.route("**/turns", (r) => {
    if (r.request().method() !== "POST") return r.continue();
    const b = JSON.parse(r.request().postData()!);
    b.contexts[0].confirmed = { ...(b.contexts[0].confirmed ?? {}), label_ids: ["lbl-3"] };
    return r.continue({ postData: JSON.stringify(b) });
  });
  await page.getByRole("checkbox", { name: /BTCUSDT/ }).check();
  const refused = page.waitForResponse((r) => r.url().endsWith("/turns") && r.request().method() === "POST");
  await page.getByLabel("Pesan").fill("Konfirmasi harga");
  await page.getByRole("button", { name: "Kirim" }).click();
  const res = await refused;
  expect(res.status()).toBe(422);
  expect((await res.json()).code).toBe("INVALID_INPUT");
});

test("D-68: the waiting message follows the real stage — reading the image until its observation is stored, then composing; a cached reading skips reading", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  await pickFile(page, await imagePng(78));
  // hold the POST answer (the server has already finished) so the client's stage polling can be seen
  await page.route("**/turns", async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    const res = await r.fetch();
    await new Promise((ok) => setTimeout(ok, 4500));
    return r.fulfill({ response: res });
  });
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  // The answer can only render after the held POST is released; wait for that instead of racing the 4.5 s hold
  // against the assertion timeout (CI 40660447260 / 40712984855: hold + a 2.6 s conversation refetch > 5 s).
  const held = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/turns"));
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Membaca gambar…")).toBeVisible();
  await expect(page.getByText("Gambar sudah dibaca. Menyusun jawaban…")).toBeVisible();
  await held;
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  await page.getByLabel("Pesan").fill("Lalu?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Menyusun jawaban…/ })).toBeVisible(); // same image, stored reading: no "reading" stage
  await expect(page.getByText("Membaca gambar…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Batal menunggu" })).toHaveCount(0, { timeout: 15_000 });
  // review F1: a stored reading the server does not mark active (e.g. an older observer version) never counts as already read
  await page.route("**/api/mentor/conversations/*?limit=*", async (r) => {
    const res = await r.fetch();
    const c = await res.json();
    for (const i of c.images ?? []) for (const o of i.observations) o.active = false;
    return r.fulfill({ response: res, json: c });
  });
  await page.reload(); // the conversation state now comes through the route
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.").first()).toBeVisible();
  await page.getByLabel("Pesan").fill("Dan?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("Membaca gambar…")).toBeVisible();
  await expect(page.getByRole("button", { name: "Batal menunggu" })).toHaveCount(0, { timeout: 15_000 });
  await page.unrouteAll({ behavior: "wait" });
});

// ---------------------------------------------------------------- D-67 owner app trial UI (cookie = the permit's answer; test provider)
test("owner trial UI: permitted dataset image analysed qualitatively, metadata confirm, refresh; other image not offered; trial terms; usage limit message", async ({ browser }) => {
  const ctx = await browser.newContext();
  const access = (o: object) => ctx.addCookies([{ name: "mentor_test_live_access", url: "http://127.0.0.1:3100", value: JSON.stringify(o) }]);
  const page = await ctx.newPage();
  await login(page);
  await freshConversation(page);
  await pickFile(page, await imagePng(55)); // stands in for a permitted dataset image (its server-side hash goes into the permit answer)
  await expect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible(); // upload stored
  const conv = await page.evaluate(() => localStorage.getItem("mentor.conversation"));
  const sha = (await (await page.request.get(`/api/mentor/conversations/${conv}`)).json()).draft.sha256 as string;
  const ok = { flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: null, reason: null, left: { http: 120, generations: 60, usd: 0.9 }, imageSha256s: ["0".repeat(64), sha], trial: true };
  await access(ok);
  await page.reload();
  const card = page.getByRole("status", { name: "Status uji AI nyata" });
  await expect(card).toContainText("Sisa jatah bersama: 120 request API · 60 panggilan model · USD 0.9000.");
  await page.getByLabel("Pesan").fill("gambar ini menunjukkan apa ya?"); // free-form, no template
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  await page.getByRole("button", { name: /Periksa label \(2\)/ }).click();
  await expect(page.getByRole("note").filter({ hasText: /tidak dipakai sebagai harga/ })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /64,250\.5/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: /BTCUSDT/ }).check();
  await page.getByLabel("Pesan").fill("apa arti symbol yang saya pilih?");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi.")).toBeVisible();
  await page.reload(); // refresh keeps the conversation and its confirmed metadata
  await expect(page.getByText("apa arti symbol yang saya pilih?")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^1 label dikonfirmasi$/ })).toBeVisible();

  await pickFile(page, await imagePng(56)); // not permitted
  await expect(card.getByText(/hanya menganalisis clear\.png dan gambar dataset yang disetujui/)).toBeVisible();
  await page.getByLabel("Pesan").fill("jelaskan gambar ini");
  await expect(page.getByRole("button", { name: "Kirim" })).toBeDisabled();

  await access({ flows: [], conversationId: null, reason: "Setujui ketentuan pilot dulu sebelum memakai AI nyata.", consentRequired: true, trial: true });
  await page.reload();
  await expect(card.getByText("Ketentuan uji owner", { exact: true })).toBeVisible();
  await expect(card).toContainText("dicocokkan dari isi gambar di server");
  await expect(card.getByRole("button", { name: "Saya setuju dengan ketentuan uji" })).toBeVisible();

  await access({ flows: [], conversationId: null, reason: "Jatah uji AI nyata untuk analisis gambar baru sudah habis. App tidak beralih ke provider tiruan.", trial: true });
  await page.reload();
  await expect(card).toContainText("Uji AI nyata sedang tidak tersedia: Jatah uji AI nyata untuk analisis gambar baru sudah habis.");
});

test("conversation menu: new conversation clears chart, history reopens it, another account cannot list it", async ({ page }) => {
  await login(page);
  const first = await page.evaluate(() => localStorage.getItem("mentor.conversation"));
  expect(first).toBeTruthy();
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await page.getByRole("button", { name: "Explain Chart", exact: true }).click();
  await expect(page.getByText("Observasi", { exact: true }).first()).toBeVisible();
  await page.getByLabel("Menu akun").click();
  await page.getByRole("button", { name: "Percakapan baru", exact: true }).click();
  await expect(page).toHaveURL(/\/\?c=[0-9a-f-]+$/);
  await expect(page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true })).toBeEnabled();
  const second = await page.evaluate(() => localStorage.getItem("mentor.conversation"));
  expect(second).not.toBe(first);
  await expect(page.getByText("Belajar konsep · tanpa chart", { exact: true }).first()).toBeVisible();
  const listed = await (await page.request.get("/api/mentor/conversations")).json();
  expect(listed.conversations.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining([first, second]));
  await page.getByLabel("Menu akun").click();
  await page.getByLabel("Buka percakapan").selectOption(first!);
  await expect(page).toHaveURL(new RegExp(`c=${first}`));
  await expect(page.getByText("WETH/USDC · 1h · Historical chart data", { exact: true }).first()).toBeVisible();
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await login(page, process.env.DEV_USER_B_EMAIL!);
  const other = await (await page.request.get("/api/mentor/conversations")).json();
  expect(other.conversations.some((c: { id: string }) => [first, second].includes(c.id))).toBe(false);
  expect((await page.request.get(`/api/mentor/conversations/${first}`)).status()).toBe(404);
});

// ---------------------------------------------------------------- D-89 Practice label/continuation, structured Check (test provider = mock)
const turnPosts = (page: Page) => {
  const bodies: { action: string; message: string; contexts: { source_type: string; snapshot_id?: string }[] }[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/turns$/.test(new URL(r.url()).pathname)) bodies.push(r.postDataJSON()); });
  return bodies;
};
const PQ = "Jika close kembali di bawah area, apa artinya untuk ide breakout?";
const SIMILAR_Q = "Soal serupa: jika close kembali di atas area setelah breakdown, apa artinya untuk ide breakdown?";
const NEXT_Q = "Latihan berikutnya: mengapa satu candle close belum cukup sebagai konfirmasi?";
async function practiceToDone(page: Page, card = page.getByLabel("Pertanyaan aktif")) {
  await expect(card.locator(".step")).toHaveText("Soal latihan"); // not "Langkah 1": Practice is not a Guide step
  await page.getByLabel("Pesan").fill("Breakout melemah karena harga kembali ke bawah area.");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByLabel("Lanjutkan latihan")).toBeVisible();
}

test("D-89 Practice: own label; after grading two choices, no AI call until a click; one click = one PRACTICE turn with its own question", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  const posts = turnPosts(page);
  await panel(page).getByRole("button", { name: "Practice", exact: true }).click(); // choosing the mode starts the exercise
  const card = page.getByLabel("Pertanyaan aktif");
  await expect(card.locator("p")).toHaveText(PQ);
  await practiceToDone(page, card);
  const next = page.getByLabel("Lanjutkan latihan");
  await expect(next.getByRole("button")).toHaveText(["Coba soal serupa", "Latihan berikutnya"]);
  await page.waitForTimeout(500); // the choices are on screen: still only the two sends so far
  expect(posts.map((p) => p.action)).toEqual(["PRACTICE", "ASK"]);
  await next.getByRole("button", { name: "Coba soal serupa" }).dblclick(); // a double click is one turn
  await expect(card.locator("p")).toHaveText(SIMILAR_Q); // the mock answers from the compiled rule: the choice reached the prompt
  expect(posts.slice(2)).toEqual([expect.objectContaining({ action: "PRACTICE", message: "Coba soal serupa" })]);
  await expect(next).toHaveCount(0);
  await practiceToDone(page, card);
  await page.getByLabel("Lanjutkan latihan").getByRole("button", { name: "Latihan berikutnya" }).click();
  await expect(card.locator("p")).toHaveText(NEXT_Q);
  expect(posts.slice(4)).toEqual([expect.objectContaining({ action: "PRACTICE", message: "Latihan berikutnya" })]);
});

test("D-89 Practice continuation: a failed click keeps history and the typed draft, is not resent, and the choices stay", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  await panel(page).getByRole("button", { name: "Practice", exact: true }).click();
  await practiceToDone(page);
  const messages = await page.locator(".conversation .msg").count();
  await page.getByLabel("Pesan").fill("draft saya belum dikirim");
  let calls = 0;
  await page.route("**/turns", (r) => { if (r.request().method() !== "POST") return r.continue(); calls++; return r.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ code: "PROVIDER_UNAVAILABLE", message: "Mentor sedang tidak tersedia.", retryable: true }) }); });
  await page.getByLabel("Lanjutkan latihan").getByRole("button", { name: "Coba soal serupa" }).click();
  await expect(page.getByRole("button", { name: "Coba lagi" })).toBeVisible();
  await page.waitForTimeout(800);
  expect(calls).toBe(1); // no automatic resend
  await expect(page.getByLabel("Pesan")).toHaveValue("draft saya belum dikirim");
  expect(await page.locator(".conversation .msg:not(.error)").count()).toBeGreaterThanOrEqual(messages);
  await expect(page.getByLabel("Lanjutkan latihan")).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
});

test("D-89 continuation keeps the chart binding; the choices never follow a Check feedback or a Guide step", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  const posts = turnPosts(page);
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  await expect(page.locator(".historical")).toBeVisible();
  await panel(page).getByRole("button", { name: "Practice", exact: true }).click();
  await practiceToDone(page);
  await page.getByLabel("Lanjutkan latihan").getByRole("button", { name: "Latihan berikutnya" }).click();
  await expect(page.getByLabel("Pertanyaan aktif").locator("p")).toHaveText(NEXT_Q);
  const ctx = posts.map((p) => p.contexts?.[0]);
  expect(ctx.map((c) => c?.source_type)).toEqual(["PLATFORM_DATA", "PLATFORM_DATA", "PLATFORM_DATA"]); // the example chart stays the context
  expect(new Set(ctx.map((c) => c?.snapshot_id)).size).toBe(1);

  await freshConversation(page);
  await panel(page).getByRole("button", { name: "Check My Analysis" }).click();
  await expect(page.getByLabel("Pertanyaan aktif").locator(".step")).toHaveText("Analisis untuk diperiksa");
  await page.getByLabel("Pesan").fill("BTC pasti naik karena RSI oversold dan harga di atas support.");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByRole("heading", { name: "Yang perlu diperbaiki" })).toBeVisible();
  await expect(page.getByLabel("Lanjutkan latihan")).toHaveCount(0);

  await freshConversation(page);
  await panel(page).getByRole("button", { name: "Guide Me", exact: true }).click();
  await expect(page.getByLabel("Pertanyaan aktif").locator(".step")).toHaveText("Langkah 1");
  await page.getByLabel("Pesan").fill("wick sempat dicapai, close harga akhir");
  await page.getByRole("button", { name: "Kirim" }).click();
  await expect(page.getByLabel("Pertanyaan aktif").locator(".step")).toHaveText("Langkah 2");
  await expect(page.getByLabel("Lanjutkan latihan")).toHaveCount(0);
});

test("D-89 Check feedback renders as labelled blocks with a list (desktop and mobile)", async ({ page }) => {
  await login(page);
  await freshConversation(page);
  await panel(page).getByRole("button", { name: "Check My Analysis" }).click();
  await page.getByLabel("Pesan").fill("BTC pasti naik karena RSI oversold dan harga di atas support.");
  await page.getByRole("button", { name: "Kirim" }).click();
  const answer = page.locator(".msg.ai").last();
  await expect(answer.getByRole("heading")).toHaveText(["Yang tepat", "Yang perlu diperbaiki", "Contoh perbaikan"]);
  await expect(answer.locator(".feedback-block").nth(1).getByRole("listitem")).toHaveText(["kata 'pasti' terlalu kuat", "bukti pantulan belum disebut"]);
  await expect(answer).not.toContainText("Yang tepat:"); // the label became a heading, not text
  await page.setViewportSize({ width: 390, height: 844 });
  await answer.scrollIntoViewIfNeeded();
  await expect(answer.getByRole("heading", { name: "Contoh perbaikan" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

// ---------------------------------------------------------------- D-91 historical snapshot route vs image snapshots (HTTP, test provider)
test("D-91 GET /api/mentor/snapshots: own historical 200, own image snapshot 404 (was 500), another account and bad ids 404 without data; image still opens", async ({ page, browser }) => {
  await login(page);
  await freshConversation(page);
  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/mentor/snapshots");
  await page.getByRole("button", { name: "Contoh chart untuk belajar", exact: true }).click();
  const hist = (await (await created).json()).context.snapshot_id as string;
  await page.getByRole("button", { name: "Chart TradingView" }).click(); // back to the widget: the next send carries the image, not the chart
  await pickFile(page, await imagePng(77));
  const sent = page.waitForResponse((r) => r.request().method() === "POST" && /\/turns$/.test(new URL(r.url()).pathname));
  await page.getByLabel("Pesan").fill("Apa yang terlihat?");
  await page.getByRole("button", { name: "Kirim" }).click();
  const img = ((await (await sent).request().postDataJSON()).contexts[0]).attachment_id as string;
  await expect(page.getByText("[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.")).toBeVisible();
  const get = async (p: Page, id: string) => { const r = await p.request.get(`/api/mentor/snapshots/${id}`); return { status: r.status(), body: await r.text() }; };
  expect((await get(page, hist)).status).toBe(200);
  const own = await get(page, img);
  expect([own.status, JSON.parse(own.body).code]).toEqual([404, "NOT_FOUND"]);
  const content = await page.request.get(`/api/mentor/attachments/${img}/content`);
  expect([content.status(), content.headers()["content-type"]]).toEqual([200, "image/png"]); // the image's own route still works
  const b = await (await browser.newContext()).newPage();
  await login(b, process.env.DEV_USER_B_EMAIL!);
  const random = await get(b, crypto.randomUUID());
  for (const id of [hist, img, "not-a-uuid"]) {
    const r = await get(b, id);
    expect([r.status, r.body.length]).toEqual([404, random.body.length]); // same neutral answer as a random id
    expect(r.body).not.toContain(id);
  }
});
