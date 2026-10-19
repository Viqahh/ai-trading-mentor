// TA6 M2 review C1/C2 against the local Supabase Auth (same mechanism the app relies on):
// C2 — updateUser({password}) alone revokes every other session (getUser 403, refresh 400) and keeps the current one, so the
//      app does not add a sign-out call; C1 — the provider itself accepts a password change from an ordinary password
//      session (secure_password_change = false): the app's 15-minute e-mail-link rule guards only /api/auth/password.
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

process.loadEnvFile(".env.local");
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}/auth/v1/${path}`, { ...init, headers: { apikey: ANON, "content-type": "application/json", ...(init.headers ?? {}) } })
    .then(async (r) => [r.status, ((await r.json().catch(() => ({}))) as { error_code?: string }).error_code ?? null]);
const users: string[] = [];
afterAll(async () => { for (const id of users) await admin.auth.admin.deleteUser(id); });

async function twoSessions() {
  const email = `m2s-${crypto.randomUUID()}@example.test`;
  users.push((await admin.auth.admin.createUser({ email, password: "start1234x", email_confirm: true })).data.user!.id);
  const a = client(), b = client();
  const sa = (await a.auth.signInWithPassword({ email, password: "start1234x" })).data.session!;
  const sb = (await b.auth.signInWithPassword({ email, password: "start1234x" })).data.session!;
  return { a, sa, sb, email };
}

describe("M2 sessions on local Supabase Auth", () => {
  it("C2: updateUser({password}) alone revokes the other session (user 403 session_not_found, refresh 400) and keeps this one", async () => {
    const { a, sa, sb, email } = await twoSessions();
    expect(await auth("user", { headers: { authorization: `Bearer ${sb.access_token}` } })).toEqual([200, null]);
    expect((await a.auth.updateUser({ password: "changed5678y" })).error).toBeNull();
    expect(await auth("user", { headers: { authorization: `Bearer ${sb.access_token}` } })).toEqual([403, "session_not_found"]);
    expect(await auth("token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: sb.refresh_token }) })).toEqual([400, "refresh_token_not_found"]);
    expect(await auth("user", { headers: { authorization: `Bearer ${sa.access_token}` } })).toEqual([200, null]);
    expect((await client().auth.signInWithPassword({ email, password: "start1234x" })).error?.code).toBe("invalid_credentials");
  });

  it("C1 boundary: the provider accepts a password change from an ordinary password session (amr password)", async () => {
    const { a, sa } = await twoSessions();
    expect(JSON.parse(Buffer.from(sa.access_token.split(".")[1], "base64url").toString()).amr.map((m: { method: string }) => m.method)).toEqual(["password"]);
    expect((await a.auth.updateUser({ password: "direct5678y" })).error).toBeNull(); // the app's /api/auth/password would answer 403
  });
});
