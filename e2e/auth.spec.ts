// TA6 M2 accounts end to end on the local stack: controlled signup + e-mail verification + resend, forgot/reset password,
// expired/reused/tampered links, external redirects and sessions after a reset. E-mail goes to the local mail catcher
// (Mailpit, port 54324) — nothing is sent for real. Server allowlist on this test server: "@m2.example.test".
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "./fixtures";

process.loadEnvFile(".env.local");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const MAIL = "http://127.0.0.1:54324/api/v1";
const run = Date.now().toString(36);
let n = 0;
const address = (domain = "m2.example.test") => `u${run}-${++n}@${domain}`;
const GENERIC = /Jika email ini dapat dipakai, kami sudah mengirim tautan/;

async function mails(to: string): Promise<{ ID: string }[]> {
  return (await (await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()).messages ?? [];
}
/** Newest e-mail link sent to this address (waits for delivery): the app callback with token_hash (D-103 templates). */
async function link(to: string, count = 1): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = await mails(to);
    if (list.length >= count) {
      const m = await (await fetch(`${MAIL}/message/${list[0].ID}`)).json();
      return (m.HTML as string).match(/href="(https?:\/\/[^"]+\/auth\/callback\?[^"]+)"/)![1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no e-mail for ${to}`);
}
async function submitEmail(page: Page, path: string, email: string, button: RegExp) {
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  // Wait for the app's answer like a user would (the page shows it): CI run 40279156545 opened the e-mail link while
  // POST /api/auth/signup was still in flight (verify 44.614 s, POST done ~44.65 s) and local Auth refused the token.
  // A request the test drops on purpose (F2) settles too: response() is then null.
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname.startsWith("/api/auth/"));
  await page.getByRole("button", { name: button }).click();
  await (await sent).response();
}
async function setPassword(page: Page, pw: string) {
  await page.locator("input[name=password]").fill(pw);
  await page.locator("input[name=confirm]").fill(pw);
  await page.getByRole("button", { name: "Simpan password" }).click();
}
async function login(page: Page, email: string, pw: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Masuk" }).click();
}
async function account(browser: Browser, email: string, pw: string) {
  await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email, pw);
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  return { ctx, page };
}

test.afterAll(async () => {
  for (let page = 1; page < 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data.users) if (u.email?.startsWith(`u${run}-`)) await admin.auth.admin.deleteUser(u.id);
    if (data.users.length < 200) break;
  }
});

test("signup: allowlisted address → verification e-mail → link → create password (policy) → signed in; same answer for other/existing addresses", async ({ page }) => {
  const email = address();
  await submitEmail(page, "/signup", email, /Kirim tautan verifikasi/);
  await expect(page.getByRole("status")).toHaveText(GENERIC);
  for (const other of [address("elsewhere.example.test"), process.env.DEV_USER_A_EMAIL!]) { // not allowed / already registered
    await submitEmail(page, "/signup", other, /Kirim tautan verifikasi/);
    await expect(page.getByRole("status")).toHaveText(GENERIC);
  }
  expect(await mails(process.env.DEV_USER_A_EMAIL!)).toHaveLength(0);
  await page.goto(await link(email));
  await expect(page).toHaveURL(/\/auth\/password\?new=1$/);
  await expect(page.getByRole("heading", { name: "Buat password" })).toBeVisible();
  await setPassword(page, "abcdefgh"); // no digit
  await expect(page.locator("p.error")).toContainText("huruf dan angka");
  await page.locator("input[name=password]").fill("abcd1234x");
  await page.locator("input[name=confirm]").fill("abcd1234y");
  await page.getByRole("button", { name: "Simpan password" }).click();
  await expect(page.locator("p.error")).toContainText("tidak sama");
  await setPassword(page, "abcd1234x");
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await page.context().clearCookies();
  await login(page, email, "abcd1234x");
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
});

test("server-side control: signup API refuses a malformed address and never creates an account for a non-allowlisted one", async ({ request }) => {
  const bad = await request.post("/api/auth/signup", { data: { email: "not-an-email" }, headers: { origin: "http://127.0.0.1:3100" } });
  expect(bad.status()).toBe(422);
  const outsider = address("elsewhere.example.test");
  const r = await request.post("/api/auth/signup", { data: { email: outsider }, headers: { origin: "http://127.0.0.1:3100" } });
  expect([r.status(), (await r.json()).message]).toEqual([200, expect.stringMatching(GENERIC)]);
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  expect(data.users.some((u) => u.email === outsider)).toBe(false);
  const cross = await request.post("/api/auth/signup", { data: { email: address() }, headers: { origin: "https://evil.example" } });
  expect(cross.status()).toBe(403);
});

test("resend: works for an unverified account; the 4th request for one address within an hour is refused (429 + Retry-After), no extra e-mail", async ({ page, request }) => {
  // Supabase itself also allows one e-mail of a type per address per ~60 s; the endpoint answers the same either way.
  const email = address();
  await submitEmail(page, "/signup", email, /Kirim tautan verifikasi/); // request #1 for this address
  await link(email, 1);
  const send = () => request.post("/api/auth/resend", { data: { email }, headers: { origin: "http://127.0.0.1:3100" } });
  for (let i = 0; i < 2; i++) {
    const r = await send(); // #2, #3
    expect([r.status(), (await r.json()).message]).toEqual([200, expect.stringMatching(GENERIC)]);
  }
  const before = (await mails(email)).length;
  const limited = await send(); // #4
  expect([limited.status(), Number(limited.headers()["retry-after"]) > 0]).toEqual([429, true]);
  await new Promise((r) => setTimeout(r, 1500));
  expect((await mails(email)).length).toBe(before);
  await submitEmail(page, "/signup/resend", email, /Kirim ulang/);
  await expect(page.locator("p.error")).toHaveText(/^Terlalu banyak permintaan\. Coba lagi dalam \d+ (detik|menit)\.$/); // wait from Retry-After
});

test("links: a used verification link and a tampered one end on login with one neutral notice", async ({ page }) => {
  const email = address();
  await submitEmail(page, "/signup", email, /Kirim tautan verifikasi/);
  const url = await link(email);
  await page.goto(url);
  await expect(page).toHaveURL(/\/auth\/password\?new=1$/);
  await page.context().clearCookies();
  await page.goto(url); // reused
  await expect(page).toHaveURL(/\/login\?notice=link(#.*)?$/);
  await expect(page.getByRole("status")).toContainText("Tautan tidak valid, kedaluwarsa atau sudah dipakai");
  await page.goto(url.replace(/token_hash=[^&]+/, "token_hash=pkce_0000000000000000000000000000000000000000000000000000")); // tampered
  await expect(page).toHaveURL(/\/login\?notice=link(#.*)?$/);
  // the notice says how to get a new link
  await expect(page.getByRole("status").getByRole("link", { name: "Kirim ulang verifikasi" })).toHaveAttribute("href", "/signup/resend");
  await expect(page.getByRole("status").getByRole("link", { name: "Atur ulang password" })).toHaveAttribute("href", "/forgot");
});

// ---------------------------------------------------------------- D-103: links work in another browser (token_hash)
test("cross-browser signup: requested in browser A, link opened in browser B → create password → signed in; login in browser C", async ({ browser, page }) => {
  const email = address();
  await submitEmail(page, "/signup", email, /Kirim tautan verifikasi/); // browser A (holds the PKCE verifier cookie)
  const url = await link(email);
  expect(url).not.toMatch(/[?&]code=/);
  const b = await browser.newContext(), pb = await b.newPage(); // browser B: no cookies from A
  await pb.goto(url);
  await expect(pb).toHaveURL(/\/auth\/password\?new=1$/);
  await setPassword(pb, "cross1234x");
  await expect(pb).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await b.close();
  const c = await browser.newContext(), pc = await c.newPage();
  await login(pc, email, "cross1234x");
  await expect(pc).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await c.close();
});

test("cross-browser reset: requested in browser A, link opened in browser B → new password → login with it; old refused", async ({ browser, page }) => {
  const email = address();
  await admin.auth.admin.createUser({ email, password: "start1234x", email_confirm: true });
  await submitEmail(page, "/forgot", email, /Kirim tautan/); // browser A
  const b = await browser.newContext(), pb = await b.newPage();
  await pb.goto(await link(email)); // browser B
  await expect(pb.getByRole("heading", { name: "Password baru" })).toBeVisible();
  await setPassword(pb, "fresh5678y");
  await expect(pb).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await b.close();
  const c = await browser.newContext(), pc = await c.newPage();
  await login(pc, email, "start1234x");
  await expect(pc.locator("p.error")).toHaveText("Email atau password salah.");
  await login(pc, email, "fresh5678y");
  await expect(pc).toHaveURL(/127\.0\.0\.1:3100\/$/);
  await c.close();
});

test("a genuine token with a type the callback does not accept (magiclink) is refused and stays unused", async ({ browser, page }) => {
  const email = address();
  await admin.auth.admin.createUser({ email, password: "start1234x", email_confirm: true });
  await submitEmail(page, "/forgot", email, /Kirim tautan/);
  const url = await link(email);
  await page.goto(url.replace("type=recovery", "type=magiclink"));
  await expect(page).toHaveURL(/\/login\?notice=link(#.*)?$/);
  const b = await browser.newContext(), pb = await b.newPage();
  await pb.goto(url); // the real link still works once
  await expect(pb.getByRole("heading", { name: "Password baru" })).toBeVisible();
  await b.close();
});

test("an expired reset link (sent over an hour ago; otp_expiry 3600 s) ends on login with the neutral notice", async ({ browser, page }) => {
  const email = address();
  const { ctx } = await account(browser, email, "start1234x");
  await ctx.close();
  await submitEmail(page, "/forgot", email, /Kirim tautan/);
  const url = await link(email);
  // age the request in the local auth DB (the only way to pass the 1 h expiry in a test); email is a test-generated address
  execFileSync("npx", ["supabase", "db", "query", "--local", `update auth.users set recovery_sent_at = now() - interval '2 hours' where email = '${email}'`], { stdio: "ignore" });
  await page.goto(url);
  await expect(page).toHaveURL(/\/login\?notice=link(#.*)?$/);
  await expect(page.getByRole("status")).toContainText("kedaluwarsa");
});

test("forgot/reset: same answer for unknown address; link → new password; other device signed out; old password refused", async ({ page, browser }) => {
  const email = address();
  const other = await account(browser, email, "start1234x"); // already signed in elsewhere
  expect((await other.page.request.get("/api/mentor/preferences")).status()).toBe(200);
  await submitEmail(page, "/forgot", address(), /Kirim tautan/); // unknown
  await expect(page.getByRole("status")).toHaveText(GENERIC);
  await submitEmail(page, "/forgot", email, /Kirim tautan/);
  await expect(page.getByRole("status")).toHaveText(GENERIC);
  await page.goto(await link(email));
  await expect(page.getByRole("heading", { name: "Password baru" })).toBeVisible();
  await setPassword(page, "start1234x"); // same as before
  await expect(page.locator("p.error")).toContainText("berbeda");
  await setPassword(page, "fresh5678y");
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
  expect((await other.page.request.get("/api/mentor/preferences")).status()).toBe(401); // app API with the revoked session
  await other.page.reload();
  await expect(other.page).toHaveURL(/\/login/); // revoked session
  await other.ctx.close();
  await page.context().clearCookies();
  await login(page, email, "start1234x");
  await expect(page.locator("p.error")).toHaveText("Email atau password salah.");
  await login(page, email, "fresh5678y");
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
});

test("password API needs an e-mail link session: signed out → 401, ordinary password session → 403", async ({ browser, request }) => {
  const r = await request.post("/api/auth/password", { data: { password: "abcd1234x" }, headers: { origin: "http://127.0.0.1:3100" } });
  expect(r.status()).toBe(401);
  const { ctx, page } = await account(browser, address(), "start1234x");
  const res = await page.request.post("/api/auth/password", { data: { password: "other5678x" }, headers: { origin: "http://127.0.0.1:3100" } });
  expect([res.status(), (await res.json()).code]).toEqual([403, "FORBIDDEN"]);
  await ctx.close();
});

test("redirects stay on this origin: login ?next=//evil and the e-mail callback ?next=https://evil", async ({ browser, page }) => {
  const email = address();
  await admin.auth.admin.createUser({ email, password: "start1234x", email_confirm: true });
  await page.goto("/login?next=//evil.example/x");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("start1234x");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3100\/$/);
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto("/auth/callback?next=https://evil.example/x"); // no code
  await expect(p2).toHaveURL(/^http:\/\/127\.0\.0\.1:3100\/login\?notice=link(#.*)?$/);
  await ctx.close();
});

// ---------------------------------------------------------------- review b12db9f: F1 redirects, F2 lost requests
for (const [name, next] of [["tab", "/\t/evil.example/x"], ["tab + backslash", "/\t\\evil.example/x"]] as const) {
  test(`F1 ${name}: encoded in login ?next and in the callback of a SUCCESSFUL e-mail link → stays on this origin`, async ({ browser, page }) => {
    const email = address();
    await admin.auth.admin.createUser({ email, password: "start1234x", email_confirm: true });
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("start1234x");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3100\/$/);
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await submitEmail(p2, "/forgot", email, /Kirim tautan/);
    const u = new URL(await link(email));
    u.searchParams.set("next", next); // an attacker-chosen next on a genuine link
    await p2.goto(u.href);
    await expect(p2).toHaveURL(/^http:\/\/127\.0\.0\.1:3100\/(#.*)?$/); // token verified (session), redirected home
    expect((await p2.request.get("/api/mentor/preferences")).status()).toBe(200);
    await ctx.close();
  });
}

test("F2 e-mail form: a dropped request shows a safe message, re-enables the form, keeps the input; retry works", async ({ page }) => {
  const email = address();
  await page.route("**/api/auth/recover", (r) => r.abort("internetdisconnected"));
  await submitEmail(page, "/forgot", email, /Kirim tautan/);
  await expect(page.locator("p.error")).toHaveText("Koneksi terputus. Periksa jaringan lalu coba lagi.");
  await expect(page.getByRole("button", { name: "Kirim tautan" })).toBeEnabled();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.unroute("**/api/auth/recover");
  await page.getByRole("button", { name: "Kirim tautan" }).click();
  await expect(page.getByRole("status")).toHaveText(GENERIC);
});

test("F2 password form: a lost answer says the outcome is uncertain, is not resent automatically, and a manual retry works", async ({ browser, page }) => {
  const email = address();
  const { ctx } = await account(browser, email, "start1234x");
  await ctx.close();
  await submitEmail(page, "/forgot", email, /Kirim tautan/);
  await page.goto(await link(email));
  let sent = 0;
  await page.route("**/api/auth/password", (r) => (sent++, r.abort("connectionreset")));
  await setPassword(page, "fresh5678y");
  await expect(page.locator("p.error")).toContainText("belum pasti password baru tersimpan");
  await expect(page.getByRole("button", { name: "Simpan password" })).toBeEnabled();
  await page.waitForTimeout(1500);
  expect(sent).toBe(1); // no automatic resubmission
  await page.unroute("**/api/auth/password");
  await page.getByRole("button", { name: "Simpan password" }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
});
