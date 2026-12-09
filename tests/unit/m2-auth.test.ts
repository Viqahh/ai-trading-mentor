// TA6 M2 server rules without a network: closed signup, allowlist, identical answers (no enumeration), password policy,
// same-origin redirects and the e-mail-link session required to set a password.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sb = vi.hoisted(() => ({ calls: [] as string[], amr: [] as { method: string; timestamp: number }[], updateError: null as null | { code: string } }));
vi.mock("@/mentor/storage/supabase", () => ({
  authClient: async () => ({ auth: {
    resend: async () => (sb.calls.push("resend"), { error: null }),
    resetPasswordForEmail: async () => (sb.calls.push("recover"), { error: null }),
    getClaims: async () => ({ data: { claims: { amr: sb.amr } } }),
    updateUser: async () => (sb.calls.push("update"), { error: sb.updateError }),
    signOut: async (o: { scope: string }) => (sb.calls.push(`signOut:${o.scope}`), { error: null }),
  } }),
}));
const { signup, resendVerification, recover, setPassword } = await import("@/mentor/auth/service");
const { passwordProblem, safeNext, signupAllowed, signupAllowlist, GENERIC_SENT } = await import("@/mentor/auth/policy");

const db = { rpc: async () => ({ data: { outcome: "OK" }, error: null }), auth: { admin: { createUser: async () => (sb.calls.push("create"), { error: null }) } } } as never;
const req = new Request("http://127.0.0.1:3000/api/auth/x");
beforeEach(() => { sb.calls.length = 0; sb.amr = []; sb.updateError = null; vi.unstubAllEnvs(); vi.stubEnv("MENTOR_APP_ORIGIN", "http://127.0.0.1:3000"); });

describe("M2 signup control (server)", () => {
  it("closed when no allowlist: FEATURE_UNAVAILABLE before any Supabase call", async () => {
    vi.stubEnv("MENTOR_SIGNUP_ALLOWLIST", "");
    await expect(signup(db, req, { email: "a@m2.example.test" })).rejects.toMatchObject({ code: "FEATURE_UNAVAILABLE" });
    expect(sb.calls).toEqual([]);
  });
  it("allowlisted → account without password + verification; other address → nothing; both get the same answer", async () => {
    vi.stubEnv("MENTOR_SIGNUP_ALLOWLIST", "@m2.example.test, boss@x.test");
    const a = await signup(db, req, { email: " A@M2.example.test " });
    expect(sb.calls).toEqual(["create", "resend"]);
    sb.calls.length = 0;
    const b = await signup(db, req, { email: "someone@else.test" });
    expect(sb.calls).toEqual([]);
    expect(a).toEqual(b);
    expect(a).toEqual({ ok: true, message: GENERIC_SENT });
    await expect(signup(db, req, { email: "nope" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(await resendVerification(db, req, { email: "someone@else.test" })).toEqual(a);
    expect(await recover(db, req, { email: "unknown@else.test" })).toEqual(a);
  });
  it("D-103 open signup: any valid address gets an unconfirmed account + verification e-mail; same generic answer; still no password", async () => {
    vi.stubEnv("MENTOR_SIGNUP_ALLOWLIST", "");
    vi.stubEnv("MENTOR_SIGNUP_OPEN", "on");
    const a = await signup(db, req, { email: "someone@else.test" });
    expect(sb.calls).toEqual(["create", "resend"]);
    expect(a).toEqual({ ok: true, message: GENERIC_SENT });
    await expect(signup(db, req, { email: "nope" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    vi.stubEnv("MENTOR_SIGNUP_OPEN", "yes"); // only "on" opens it
    await expect(signup(db, req, { email: "x@else.test" })).rejects.toMatchObject({ code: "FEATURE_UNAVAILABLE" });
  });
  it("allowlist parsing: exact addresses and @domain suffix only", () => {
    const l = signupAllowlist({ MENTOR_SIGNUP_ALLOWLIST: " @m2.example.test ,Boss@X.test,," });
    expect(l).toEqual(["@m2.example.test", "boss@x.test"]);
    expect([signupAllowed("u@m2.example.test", l), signupAllowed("boss@x.test", l), signupAllowed("u@evilm2.example.test.io", l), signupAllowed("x@x.test", l)]).toEqual([true, true, false, false]);
  });
});

describe("M2 policy and redirects", () => {
  it("password = Supabase policy (≥ 8, letters and digits, ≤ 72 bytes)", () => {
    expect([passwordProblem("abc1234"), passwordProblem("abcdefgh"), passwordProblem("12345678"), passwordProblem("abcd1234"), passwordProblem("a1" + "é".repeat(40))])
      .toEqual(["Password minimal 8 karakter.", "Password harus berisi huruf dan angka.", "Password harus berisi huruf dan angka.", null, "Password maksimal 72 byte."]);
  });
  it("safeNext keeps same-origin paths only — decided on the parsed URL (review F1: tab, tab+backslash, dot segments)", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/x\r\nLocation: //evil", null, "",
      "/\t/evil.example/path", "/\t\\evil.example/path", "/.//evil.example/x", "/a/..//evil.example", "/\u0000/evil", "evil.example"]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBe("/");
    }
    expect([safeNext("/?c=1"), safeNext("/auth/password?new=1"), safeNext("/?c=1#top"), safeNext("/a/../b")]).toEqual(["/?c=1", "/auth/password?new=1", "/?c=1#top", "/b"]);
    for (const p of ["/", "/?c=1", "/auth/password?new=1", "/%09/evil.example"]) expect(new URL(safeNext(p), "https://mentor.example.test").origin).toBe("https://mentor.example.test");
  });
});

describe("M2 set password", () => {
  const now = () => Math.floor(Date.now() / 1000);
  it("refused (403) for a password session or an e-mail link older than 15 minutes; nothing changed", async () => {
    for (const amr of [[{ method: "password", timestamp: now() }], [{ method: "recovery", timestamp: now() - 16 * 60 }]]) {
      sb.amr = amr;
      await expect(setPassword({ password: "abcd1234x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(sb.calls).toEqual([]);
  });
  it("weak password refused before Supabase; a fresh recovery or signup link sets it; no extra sign-out call (Supabase revokes other sessions itself, review C2)", async () => {
    sb.amr = [{ method: "recovery", timestamp: now() }];
    await expect(setPassword({ password: "short1" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(sb.calls).toEqual([]);
    expect(await setPassword({ password: "abcd1234x" })).toEqual({ ok: true });
    sb.amr = [{ method: "email/signup", timestamp: now() }];
    await setPassword({ password: "abcd1234y" });
    expect(sb.calls).toEqual(["update", "update"]);
    sb.updateError = { code: "same_password" };
    await expect(setPassword({ password: "abcd1234y" })).rejects.toMatchObject({ code: "INVALID_INPUT", message: "Password baru harus berbeda dari yang lama." });
  });
});
