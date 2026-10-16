// D-67 owner app trial: approval kinds stay apart (app trial ≠ eval ≠ synthetic) and the committed proposal is NOT_APPROVED.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadAppApproval, loadOpenAIApproval, loadRealImageApproval } from "../../evals/openai-budget";
import { TRIAL_APPROVAL_PATH, TRIAL_PREFIX } from "@/mentor/core/local-live";
import { PILOT_TERMS, TRIAL_TERMS } from "@/mentor/contracts/pilot";

const PROPOSAL = "evals/proposals/openai-approval-owner-trial.proposed.json";
const filled = () => {
  const p = JSON.parse(readFileSync(PROPOSAL, "utf8"));
  delete p._status;
  const path = join(mkdtempSync(join(tmpdir(), "trial-")), "approval.json");
  writeFileSync(path, JSON.stringify({ ...p, approved_by: "test", approved_at: "2026-10-16", data_terms_decision: "test only: owner trial approval shape" }));
  return path;
};

describe("D-67 owner app trial approval", () => {
  it("the committed proposal is refused by every loader; a missing approval file is refused", () => {
    for (const load of [loadAppApproval, loadOpenAIApproval, loadRealImageApproval]) expect(load(PROPOSAL).approval).toBeNull();
    const missing = join(mkdtempSync(join(tmpdir(), "trial-")), "absent.json");
    expect(loadAppApproval(missing).reason).toMatch(/NOT_APPROVED: .* tidak ada/);
  });
  it("the active trial approval path, when present, is a valid app trial approval (absence is not an invariant)", () => {
    const { approval, reason } = loadAppApproval(TRIAL_APPROVAL_PATH);
    if (approval) expect(approval).toMatchObject({ scope: "REAL_IMAGE_APP_TRIAL" });
    else expect(reason).toMatch(/NOT_APPROVED: .* tidak ada/);
  });
  it("a filled trial approval is accepted only by the app loader; eval and synthetic loaders refuse it", () => {
    const path = filled();
    expect(loadAppApproval(path).approval).toMatchObject({ scope: "REAL_IMAGE_APP_TRIAL", allowed_units: [`${TRIAL_PREFIX}-TEXT#1`, `${TRIAL_PREFIX}-IMAGE#1`, `${TRIAL_PREFIX}-CONFIRM#1`] });
    expect(loadOpenAIApproval(path).approval).toBeNull();
    expect(loadRealImageApproval(path).approval).toBeNull();
  });
  it("the app loader never runs on the eval approval (eval budget is not used by the app) and still accepts synthetic approvals", () => {
    expect(loadRealImageApproval("evals/openai-approval-real-image.json").approval).not.toBeNull();
    expect(loadAppApproval("evals/openai-approval-real-image.json").approval).toBeNull();
    expect(loadAppApproval("evals/openai-approval-cloud-preview.json").approval).toMatchObject({ synthetic_inputs_only: true });
  });
  it("proposal: eight server-side dataset hashes, totals = ledger checkpoint 574 / USD1.3548981 + trial 120 HTTP / USD0.90", () => {
    const p = JSON.parse(readFileSync(PROPOSAL, "utf8"));
    expect(new Set(p.allowed_image_sha256).size).toBe(8);
    expect(p.allowed_image_sha256.every((h: string) => /^[a-f0-9]{64}$/.test(h))).toBe(true);
    expect([p.max_requests, p.max_cost_usd]).toEqual([574 + 120, 2.2548981]);
  });
  it("trial terms say what the trial does (qualitative, hash-matched images, storage); pilot terms unchanged", () => {
    expect(TRIAL_TERMS.join(" ")).toMatch(/dicocokkan dari isi gambar/);
    expect(TRIAL_TERMS.join(" ")).toMatch(/tidak bisa dikonfirmasi sebagai harga/);
    expect(TRIAL_TERMS.join(" ")).toMatch(/30 hari/);
    expect(PILOT_TERMS[2]).toBe("Hanya gambar uji clear.png yang dianalisis; gambar lain tidak dikirim.");
  });
});
