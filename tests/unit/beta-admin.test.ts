import { afterEach, describe, expect, it, vi } from "vitest";
import { adminApply, adminList, isAdmin } from "@/mentor/auth/admin";

// D-99: the server decides who is admin (env + DB); a non-admin never reaches the RPC.
const admin = crypto.randomUUID(), user = crypto.randomUUID();
afterEach(() => vi.unstubAllEnvs());
const db = (data: unknown) => { const rpc = vi.fn(async () => ({ data, error: null })); return { rpc, db: { rpc } as never }; };

describe("beta admin gate", () => {
  it("only ids in MENTOR_BETA_ADMIN_IDS; empty = nobody", () => {
    expect(isAdmin(admin, {})).toBe(false);
    expect(isAdmin(admin, { MENTOR_BETA_ADMIN_IDS: ` ${admin} ,x` })).toBe(true);
    expect(isAdmin(user, { MENTOR_BETA_ADMIN_IDS: admin })).toBe(false);
  });
  it("non-admin: FORBIDDEN without calling the database", async () => {
    vi.stubEnv("MENTOR_BETA_ADMIN_IDS", admin);
    const { rpc, db: d } = db("OK");
    await expect(adminList(d, user)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(adminApply(d, user, { op: "ADD", email: "a@b.co" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("env admin but not in the DB table: the RPC refuses → FORBIDDEN; bad input never reaches it", async () => {
    vi.stubEnv("MENTOR_BETA_ADMIN_IDS", admin);
    await expect(adminApply(db("FORBIDDEN").db, admin, { op: "ADD", email: "a@b.co" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { rpc, db: d } = db("OK");
    await expect(adminApply(d, admin, { op: "DELETE", email: "a@b.co" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(adminApply(d, admin, { op: "ADD", email: "nope" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(rpc).not.toHaveBeenCalled();
    await expect(adminApply(db("FULL").db, admin, { op: "ADD", email: "A@B.co " })).rejects.toThrow(/Batas 7/);
  });
  it("sends only the operation and the normalised e-mail", async () => {
    vi.stubEnv("MENTOR_BETA_ADMIN_IDS", admin);
    const rpc = vi.fn(async (name: string) => ({ data: name === "mentor_beta_admin_apply" ? "OK" : { outcome: "OK", cap: 7, active: 1, accounts: [] }, error: null }));
    await adminApply({ rpc } as never, admin, { op: "PAUSE", email: " A@B.co " });
    expect(rpc).toHaveBeenCalledWith("mentor_beta_admin_apply", { p_op: "PAUSE", p_email: "a@b.co" }); // no identity parameter: the DB uses auth.uid()
  });
});
