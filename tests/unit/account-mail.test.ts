import { describe, expect, it, vi } from "vitest";
import { mailProblem } from "@/mentor/auth/service";
import { contactEmail, requestDeletion } from "@/mentor/auth/account";

describe("D-103 mail errors are told, not hidden", () => {
  it("no custom SMTP (team-only) and the hourly cap get honest messages; other errors keep the generic answer", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => mailProblem({ code: "email_address_not_authorized", status: 400 })).toThrow(/server email Luna AI belum dikonfigurasi/);
    expect(() => mailProblem({ code: "over_email_send_rate_limit", status: 429 })).toThrow(/Batas pengiriman email/);
    expect(() => mailProblem({ code: "user_not_found", status: 400 })).not.toThrow();
    expect(() => mailProblem(null)).not.toThrow();
    expect(log.mock.calls.map((c) => String(c[0])).join(" ")).not.toMatch(/@/); // the address is never logged
    log.mockRestore();
  });
});

describe("D-103 contact and deletion request", () => {
  it("contact comes from MENTOR_CONTACT_EMAIL only when it is an address", () => {
    expect(contactEmail({ MENTOR_CONTACT_EMAIL: " ops@example.co.id " })).toBe("ops@example.co.id");
    expect(contactEmail({ MENTOR_CONTACT_EMAIL: "belum" })).toBeNull();
    expect(contactEmail({})).toBeNull();
  });
  it("the request goes through the user's session RPC with a note only (no account id), trimmed to 500 chars", async () => {
    const rpc = vi.fn(async (name: string) => ({ data: name === "mentor_request_account_deletion" ? "OK" : "2026-12-09T09:00:00Z", error: null }));
    expect(await requestDeletion({ rpc } as never, { note: "x".repeat(900), user_id: "someone-else" })).toEqual({ requested_at: "2026-12-09T09:00:00Z" });
    expect(rpc.mock.calls[0]).toEqual(["mentor_request_account_deletion", { p_note: "x".repeat(500) }]);
  });
});
