import { beforeEach, describe, expect, it, vi } from "vitest";

// D-103: GET /api/mentor/live enrols through the user's OWN session client and explains FULL/PAUSED honestly.
const state = { enrol: "OK", access: { flows: [] as string[], conversationId: null, reason: "Akun ini belum punya slot beta Luna AI.", production: true, beta: true } as Record<string, unknown> };
const sessionRpc = vi.fn(async (name: string) => ({ data: name === "mentor_beta_self_enroll" ? state.enrol : null, error: null }));
const adminRpc = vi.fn(async () => ({ data: null, error: null }));
const consent = vi.fn(async () => {});
vi.mock("@/mentor/storage/supabase", () => ({ sessionUserId: async () => "11111111-1111-4111-8111-111111111111", authClient: async () => ({ rpc: sessionRpc }), adminDb: () => ({ rpc: adminRpc }) }));
vi.mock("@/mentor/core/rate-limit", () => ({ rateCheck: async () => {}, rateScale: () => 1, trustedIp: () => "127.0.0.1" }));
vi.mock("@/mentor/core/local-live", async (orig) => ({ ...(await orig<object>()), localLive: () => null, previewLive: () => null }));
vi.mock("@/mentor/core/production-live", () => ({ productionLive: () => null }));
vi.mock("@/mentor/core/beta-live", async (orig) => ({ ...(await orig<object>()), betaLive: () => ({ scope: "beta", access: async () => state.access, consent }) }));

const get = async () => { const { GET } = await import("../../src/app/api/mentor/live/route"); return (await GET(new Request("http://127.0.0.1/api/mentor/live"), { params: Promise.resolve({}) })).json(); };
beforeEach(() => { sessionRpc.mockClear(); adminRpc.mockClear(); process.env.MENTOR_TEST_PROVIDER = ""; });

describe("live access with self-enrolment", () => {
  it("calls the RPC with the session client only (never the service client)", async () => {
    await get();
    expect(sessionRpc).toHaveBeenCalledWith("mentor_beta_self_enroll");
    expect(adminRpc).not.toHaveBeenCalledWith("mentor_beta_self_enroll", expect.anything());
  });
  it("beta full: says so and promises nothing; no flows", async () => {
    state.enrol = "FULL";
    const r = await get();
    expect(r.reason).toMatch(/^Beta Luna AI sedang penuh \(7 akun aktif\)\..*belum mendapat akses AI/);
    expect(r.flows).toEqual([]);
  });
  it("paused account: told it is paused, not re-enrolled", async () => {
    state.enrol = "PAUSED";
    expect((await get()).reason).toBe("Akses beta akunmu sedang dijeda oleh admin.");
  });
  it("slot taken: the normal consent step follows (access unchanged)", async () => {
    state.enrol = "OK"; state.access = { ...state.access, consentRequired: true, reason: null };
    expect(await get()).toMatchObject({ consentRequired: true, reason: null });
  });
});

describe("POST /api/mentor/live (consent) through the real handler", () => {
  it("passes the version the page showed to the permit (the handler reads the body once)", async () => {
    const { POST } = await import("../../src/app/api/mentor/live/route");
    const res = await POST(new Request("http://127.0.0.1/api/mentor/live", { method: "POST", body: JSON.stringify({ terms_version: "beta-2" }),
      headers: { "content-type": "application/json", origin: "http://127.0.0.1", host: "127.0.0.1" } }), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    expect(consent).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", "beta-2");
  });
});
