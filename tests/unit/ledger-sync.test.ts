// Ledger checkpoint reconciliation before a cloud scope may go live (Codex review 5b761eb): count AND committed USD, fail-closed.
import { describe, expect, it } from "vitest";
import { assertCloudTarget, assertReconciled } from "../../evals/ledger-sync";

const local = { requests: 382, committed_usd: 0.7492049 };
describe("assertReconciled", () => {
  it("accepts an identical checkpoint (float noise below 1e-9)", () => {
    expect(() => assertReconciled(local, { requests: 382, committed_usd: 0.7492049 })).not.toThrow();
    expect(() => assertReconciled({ requests: 382, committed_usd: 0.749204899999999 }, { requests: 382, committed_usd: 0.7492049 })).not.toThrow();
  });
  it.each([
    ["same count, different cost", { requests: 382, committed_usd: 0.7 }],
    ["different count", { requests: 381, committed_usd: 0.7492049 }],
    ["non-finite cloud cost", { requests: 382, committed_usd: Number.NaN }],
    ["infinite cloud cost", { requests: 382, committed_usd: Infinity }],
    ["cost off by 1e-6", { requests: 382, committed_usd: 0.7492059 }],
  ])("refuses: %s", (_n, cloud) => expect(() => assertReconciled(local, cloud)).toThrow(/tidak identik/));
  it("refuses a non-finite local cost too", () => expect(() => assertReconciled({ requests: 382, committed_usd: Number.NaN }, { requests: 382, committed_usd: Number.NaN })).toThrow());
});
describe("assertCloudTarget", () => {
  it("only https://<ref>.supabase.co for the named ref", () => {
    expect(() => assertCloudTarget("https://ikxmwubmazbzosceiflr.supabase.co", "ikxmwubmazbzosceiflr")).not.toThrow();
    for (const [u, r] of [["http://127.0.0.1:54321", "ikxmwubmazbzosceiflr"], ["https://otherprojectrefxxxxxx.supabase.co", "ikxmwubmazbzosceiflr"], ["https://ikxmwubmazbzosceiflr.supabase.co", undefined]])
      expect(() => assertCloudTarget(u, r)).toThrow();
  });
});
