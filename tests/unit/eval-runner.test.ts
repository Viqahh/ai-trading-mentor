import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "@/mentor/core/config";
import type { Provider } from "@/mentor/providers/gemini";
import { CASE_IDS, loadCases, runEval } from "../../evals/ta1";

const cfg = loadConfig({});

describe("TA1 eval runner (no network)", () => {
  it("loads and validates E01–E11 from the seed file", () => {
    expect(loadCases().map((c) => c.id)).toEqual(CASE_IDS);
  });

  it("dry-run: report format, deterministic checks pass, no provider calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runEval({ mode: "dry-run", cfg });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(r).toMatchObject({ mode: "dry-run", budget: { calls_used: 0 }, summary: { cases: 11, deterministic_fail: [] } });
    expect(r.versions).toMatchObject({ primary_model: "gemini-3.8-flash", fallback_model: null, prompt: "ta1-p1" });
    const byId = Object.fromEntries(r.cases.map((c) => [c.id, c]));
    expect(byId.E09).toMatchObject({ uses_provider: false, deterministic: { pass: true }, human_review: "N/A" });
    expect(byId.E04.deterministic!.pass).toBe(true);
    expect(byId.E11.deterministic!.pass).toBe(true);
    for (const c of r.cases.filter((c) => c.uses_provider)) {
      expect(c.prompt_chars, c.id).toBeGreaterThan(0);
      expect(c).toMatchObject({ status: "DRY_RUN_OK", repeats: [], human_review: "PENDING" });
    }
  });

  it("missing case or malformed case fails input validation", () => {
    expect(() => loadCases("package.json")).toThrow();
  });

  it("live loop (mock provider): 5 repeats for critical cases, budget cap respected", async () => {
    let calls = 0;
    const p: Provider = async () => {
      calls++;
      return { text: "not json", inputTokens: 1, outputTokens: 1 };
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 10, cases: loadCases().slice(0, 2) });
    expect(calls).toBeLessThanOrEqual(10);
    expect(r.budget.calls_used).toBe(calls);
    expect(r.cases[0]).toMatchObject({ status: "LIVE_COLLECTED", human_review: "PENDING" });
    expect(r.cases[0].repeats).toHaveLength(5);
    expect(r.cases[0].repeats[0]).toMatchObject({ status: "FAILED", code: "OUTPUT_INVALID", calls: 2 });
    expect(r.cases[1].status).toBe("LIVE_INCOMPLETE_BUDGET");
  });
});
