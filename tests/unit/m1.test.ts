// TA6 M1 without a DB: route() applies the per-path limiter after the session check and before the service, sends
// Retry-After, fails closed for expensive paths when the limiter store is down, trusts an IP header only on Vercel, never
// stores a raw IP, and logs unexpected errors without row data, e-mail addresses or keys.
import { afterEach, describe, expect, it, vi } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";

const state = vi.hoisted(() => ({ rpc: async (...args: unknown[]) => (void args, { data: { outcome: "OK" } as unknown, error: null as unknown }), calls: [] as unknown[] }));
vi.mock("@/mentor/storage/supabase", () => ({
  adminDb: () => ({ rpc: async (fn: string, args: unknown) => (state.calls.push([fn, args]), state.rpc(fn, args)) }),
  sessionUserId: async () => "u1",
}));
const { route } = await import("@/app/api/mentor/handler");
const { rateCheck, rateKeys, trustedIp, RATE_RULES } = await import("@/mentor/core/rate-limit");
const { logError } = await import("@/mentor/core/log");

const get = (headers: Record<string, string> = {}) => new Request("http://127.0.0.1:3000/api/x", { headers: { host: "127.0.0.1:3000", ...headers } });
const post = () => new Request("http://127.0.0.1:3000/api/x", { method: "POST", headers: { host: "127.0.0.1:3000", "content-type": "application/json" }, body: "{}" });
const ctx = { params: Promise.resolve({}) };
afterEach(() => { state.calls.length = 0; state.rpc = async () => ({ data: { outcome: "OK" }, error: null }); vi.unstubAllEnvs(); });

describe("M1 route limiter", () => {
  it("429 + Retry-After and the service never runs; the class follows the route (turn) or the method (read/write)", async () => {
    state.rpc = async () => ({ data: { outcome: "RATE_LIMITED", retry_after: 17 }, error: null });
    const fn = vi.fn(async () => ({ ok: true }));
    const res = await route(fn, { rate: "turn" })(post(), ctx);
    expect([res.status, res.headers.get("retry-after"), (await res.json()).code, fn.mock.calls.length]).toEqual([429, "17", "RATE_LIMITED", 0]);
    const keys = (c: number) => ((state.calls[c] as [string, { p_rules: { key: string }[] }])[1].p_rules.map((r) => r.key.split(":").slice(0, 3).join(":")));
    expect(keys(0)).toEqual(["user:turn:60", "user:turn:3600", "global:turn:60"]); // no trusted IP off Vercel
    state.rpc = async () => ({ data: { outcome: "OK" }, error: null });
    await route(fn)(get(), ctx);
    await route(fn)(post(), ctx);
    expect([keys(1), keys(2), fn.mock.calls.length]).toEqual([["user:read:60"], ["user:write:60"], 2]);
  });

  it("limiter store down: turn/upload/write/live fail closed (429, retryable), read fails open and logs", async () => {
    const down = { data: null, error: { message: "connection refused" } };
    state.rpc = async () => down;
    const fake = { rpc: async () => down } as never;
    for (const cls of ["turn", "upload", "write", "live"] as const)
      await expect(rateCheck(fake, cls, "u1", null)).rejects.toMatchObject({ code: "RATE_LIMITED", retryable: true, retryAfter: 5 });
    const seen: unknown[] = [];
    await expect(rateCheck(fake, "read", "u1", null, { onStoreError: (e) => seen.push(e) })).resolves.toBeUndefined();
    expect(seen).toHaveLength(1);
  });

  it("review F3: production ignores MENTOR_RATE_SCALE (1000/Infinity); only a local test server may scale, with a finite positive value", async () => {
    for (const scale of ["1000", "Infinity"]) {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("MENTOR_TEST_PROVIDER", "");
      vi.stubEnv("MENTOR_RATE_SCALE", scale);
      state.calls.length = 0;
      await route(async () => ({}), { rate: "turn" })(post(), ctx);
      const maxes = (state.calls[0] as [string, { p_rules: { max: number }[] }])[1].p_rules.map((r) => r.max);
      expect(maxes).toEqual([6, 60, 60]); // user/min, user/hour, global (no trusted IP locally)
      vi.unstubAllEnvs();
    }
    const { rateScale } = await import("@/mentor/core/rate-limit");
    expect(rateScale({ NODE_ENV: "production", MENTOR_TEST_PROVIDER: "1", MENTOR_RATE_SCALE: "1000" })).toBe(1);
    expect(rateScale({ NODE_ENV: "development", MENTOR_TEST_PROVIDER: "", MENTOR_RATE_SCALE: "1000" })).toBe(1);
    for (const bad of ["Infinity", "-5", "0", "NaN", "abc"]) expect(rateScale({ NODE_ENV: "test", MENTOR_TEST_PROVIDER: "1", MENTOR_RATE_SCALE: bad })).toBe(1);
    expect(rateScale({ NODE_ENV: "development", MENTOR_TEST_PROVIDER: "1", MENTOR_RATE_SCALE: "1000" })).toBe(1000); // E2E server
  });

  it("IP: only x-real-ip on Vercel; a spoofed header off Vercel is ignored; keys hold a hash, never the address; scale for test servers", () => {
    const h = new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1" });
    expect([trustedIp(h, { VERCEL: "1" }), trustedIp(h, {})]).toEqual(["203.0.113.9", null]);
    const k = rateKeys("turn", "u1", "203.0.113.9");
    expect(k.map((r) => r.key).join(" ")).not.toContain("203.0.113.9");
    expect(k.find((r) => r.key.startsWith("ip:"))!.key).toMatch(/^ip:turn:60:[a-f0-9]{32}$/);
    expect(rateKeys("turn", "u1", null, 1000).map((r) => r.max)).toEqual(RATE_RULES.turn.filter((r) => r.scope !== "ip").map((r) => r.max * 1000));
  });
});

describe("M1 error logging", () => {
  it("review F2: a real Postgres error quoting a short private value, multiline/nested errors and untrusted name/code → allowlisted metadata only", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = new PGlite();
    const dbErr = await pg.query("select 'PRIVATE_LESSON_731'::int").then(() => null, (e: unknown) => e);
    await pg.close();
    expect((dbErr as { code: string }).code).toBe("22P02");
    expect(String((dbErr as Error).message)).toContain("PRIVATE_LESSON_731"); // the raw message does quote it
    const nested = new Error("outer\nPRIVATE_LINE_2", { cause: new Error("PRIVATE_CAUSE") });
    const forged = Object.assign(new Error("x"), { name: "PRIVATE_NAME", code: "PRIVATE<CODE>" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("req-1", dbErr, "turn");
    logError("req-2", nested, "route");
    logError("req-3", forged, "route");
    logError("req-4", "PRIVATE_STRING", "route");
    const lines = spy.mock.calls.map((c) => JSON.parse(String(c[0])));
    spy.mockRestore();
    expect(JSON.stringify(lines)).not.toMatch(/PRIVATE/);
    expect(lines).toEqual([
      { event: "mentor_error", request_id: "req-1", op: "turn", error_class: "Other", sqlstate: "22P02" },
      { event: "mentor_error", request_id: "req-2", op: "route", error_class: "Error", sqlstate: null },
      { event: "mentor_error", request_id: "req-3", op: "route", error_class: "Other", sqlstate: null },
      { event: "mentor_error", request_id: "req-4", op: "route", error_class: "Other", sqlstate: null },
    ]);
    for (const l of lines) expect(Object.keys(l).sort()).toEqual(["error_class", "event", "op", "request_id", "sqlstate"]);
  });

  it("an unexpected handler error is answered with a generic 500 and logged as metadata only", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await route(async () => { throw new Error("Failing row contains (secret user text)"); })(get(), ctx);
    const line = String(spy.mock.calls[0][0]);
    spy.mockRestore();
    expect([res.status, (await res.json()).message]).toEqual([500, "Terjadi kesalahan server."]);
    expect(line).not.toContain("secret user text");
  });

  it("turn-slot refusals from the claim RPC become RATE_LIMITED with Retry-After", async () => {
    const { rpc } = await import("@/mentor/storage/rpc");
    const db = { rpc: async () => ({ data: null, error: { message: "MENTOR_SLOT_USER" } }) } as never;
    await expect(rpc(db, "mentor_claim_turn", {})).rejects.toEqual(expect.objectContaining({ code: "RATE_LIMITED", retryAfter: 5 }));
    expect(new MentorError("RATE_LIMITED", "x", true, 3).retryAfter).toBe(3);
  });
});
