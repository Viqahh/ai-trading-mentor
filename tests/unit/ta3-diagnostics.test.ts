// TA3 smoke diagnostics (review 26b1664): the real SDK adapter behind a fetch mock (fake key, synthetic fixture).
// Failed calls keep diag (HTTP status, error codes, usage) and a sanitized, bounded provider reason in reports and
// unit evidence; secrets and image data never appear. The request body is checked against the Interactions API docs.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OBSERVATION_JSON_SCHEMA } from "@/mentor/core/compile";
import { safeErrorDetail } from "@/mentor/core/generate";
import { geminiProvider } from "@/mentor/providers/gemini";
import { runTa3 } from "../../evals/ta3";

const FAKE_KEY = "test-key-not-real";
const env = { MENTOR_PRIMARY_MODEL: "gemini-3.6-flash", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
const CLEAR_B64 = readFileSync("fixtures/ta3/clear.png").toString("base64");
type Body = { model: string; system_instruction?: string; input: unknown; response_format?: unknown; store?: boolean; generation_config?: Record<string, unknown> };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const interaction = (text: string, o: Record<string, unknown> = {}) => ({
  id: "v1_test", model: "gemini-3.6-flash", status: "completed", created: "2026-10-11T00:00:00Z", updated: "2026-10-11T00:00:01Z",
  steps: [{ type: "model_output", content: [{ type: "text", text }] }],
  usage: { total_input_tokens: 1200, total_output_tokens: 300, total_thought_tokens: 40, total_tokens: 1540 }, ...o,
});
const OBS = JSON.stringify({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Harga turun bertahap.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null }],
  uncertainties: [], needs_clarification: false });
/** Fetch mock: observer requests (image in input) and tutor requests get their own scripted response. */
function mockFetch(observer: () => Response | Promise<Response>, tutor?: (body: Body) => Response) {
  const bodies: Body[] = [];
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    const body = JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()) as Body;
    bodies.push(body);
    return Array.isArray(body.input) ? observer() : tutor!(body);
  });
  vi.stubGlobal("fetch", f);
  return { f, bodies };
}
const run = (usagePath = join(mkdtempSync(join(tmpdir(), "ta3d-")), "usage.jsonl")) =>
  runTa3({ mode: "mock", provider: geminiProvider(FAKE_KEY), env, units: ["T3-CLEAR#1"], usagePath }).then((r) => ({ r, usagePath }));
const evidenceOf = (usagePath: string) => {
  const unit = readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.kind === "unit");
  return readFileSync(unit.evidence, "utf8");
};

afterEach(() => vi.unstubAllGlobals());

describe("TA3 diagnostics through the real SDK adapter (fetch mock)", () => {
  it("HTTP 400 with reason + field location: one request, no repair/tutor/fallback; status and safe detail in report and evidence", async () => {
    const { f, bodies } = mockFetch(() => json({ error: { code: 400, message: "Invalid value at 'input[1].mime_type' (synthetic)", status: "INVALID_ARGUMENT",
      details: [{ "@type": "type.googleapis.com/google.rpc.BadRequest", fieldViolations: [{ field: "input[1].mime_type", description: "synthetic violation" }] }] } }, 400));
    const { r, usagePath } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    const st = r.results[0].stages[0];
    expect([st.status, st.calls.length]).toEqual(["FAILED:PROVIDER_UNAVAILABLE", 1]); // public error stays generic
    expect(st.calls[0]).toMatchObject({ stage: "OBSERVER", purpose: "PRIMARY", outcome: "ERROR", error_class: "INVALID_REQUEST",
      input_tokens: null, output_tokens: null, thought_tokens: null, diag: { http_status: 400, error_codes: ["INVALID_ARGUMENT"], model: null } });
    expect(st.calls[0].error_detail).toBe("400 Invalid value at 'input[1].mime_type' (synthetic) | fields: input[1].mime_type: synthetic violation");
    expect([r.provider_calls, r.call_records]).toEqual([1, 1]);
    expect(evidenceOf(usagePath)).toContain("input[1].mime_type: synthetic violation");
    expect(evidenceOf(usagePath)).toContain('"http_status": 400');

    // Serialized observer body vs Interactions API docs (CreateInteraction / ImageContent / TextResponseFormat / GenerationConfig).
    const b = bodies[0];
    expect(Object.keys(b).sort()).toEqual(["generation_config", "input", "model", "response_format", "store", "system_instruction"]);
    expect(b).toMatchObject({ model: "gemini-3.6-flash", store: false, generation_config: { max_output_tokens: 1500, thinking_level: "low" },
      response_format: { type: "text", mime_type: "application/json", schema: OBSERVATION_JSON_SCHEMA } });
    expect(b.input).toEqual([{ type: "text", text: expect.stringContaining("Deskripsikan gambar chart") }, { type: "image", data: CLEAR_B64, mime_type: "image/png" }]);
    expect(typeof b.system_instruction).toBe("string");
  });

  it("secret sentinels and image data in a provider error never reach the report, evidence or logs", async () => {
    const SENTINELS = ["AIzaSyFAKESENTINEL0123456789abcdef", "SENTINEL_BEARER_9f8e7d6c", CLEAR_B64.slice(0, 64)];
    const logs: string[] = [];
    for (const m of ["log", "error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.map(String).join(" ")));
    mockFetch(() => json({ error: { code: 400, message: `Bad request key=${SENTINELS[0]} Authorization: Bearer ${SENTINELS[1]} echo ${SENTINELS[2]}`, status: "INVALID_ARGUMENT" } }, 400));
    const { r, usagePath } = await run();
    const where = { report: JSON.stringify(r), evidence: evidenceOf(usagePath), ledger: readFileSync(usagePath, "utf8"), logs: logs.join("\n") };
    for (const s of [...SENTINELS, FAKE_KEY]) for (const [k, v] of Object.entries(where)) expect(v.includes(s), `${k} contains ${s.slice(0, 12)}`).toBe(false);
    const detail = r.results[0].stages[0].calls[0].error_detail!;
    expect(detail).toBe("400 Bad request key=[redacted] Authorization=[redacted] [redacted] echo [redacted-data]");
    vi.restoreAllMocks();
  });

  it("success keeps diag (model, usage) with no error detail", async () => {
    mockFetch(() => json(interaction(OBS)), (body) => {
      const d = JSON.parse(String(body.input)).DATA;
      return json(interaction(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [],
        sections: [{ kind: "OBSERVATION", text: "Harga turun bertahap.", context_ids: [d.image.context.context_id], evidence_refs: [d.image.image_observation_untrusted.observations[0].evidence_ref] }] })));
    });
    const { r } = await run();
    const calls = r.results[0].stages[0].calls;
    expect(calls.map((c) => [c.stage, c.outcome, c.error_detail, c.diag?.model, c.input_tokens, c.diag?.interaction_status]))
      .toEqual([["OBSERVER", "OK", null, "gemini-3.6-flash", 1200, "completed"], ["TUTOR", "OK", null, "gemini-3.6-flash", 1200, "completed"]]);
    expect(r.results[0].status).toBe("DONE");
  });

  it("incomplete: one call, INCOMPLETE with interaction status and reported usage; never repaired", async () => {
    const { f } = mockFetch(() => json(interaction("", { status: "incomplete", steps: [] })));
    const { r } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "INCOMPLETE", input_tokens: 1200, diag: { interaction_status: "incomplete", output_present: false },
      error_detail: expect.stringContaining("interaction status incomplete") });
  });

  it("timeout: PROVIDER_DEADLINE, unknown status/tokens stay null", async () => {
    mockFetch(() => Promise.reject(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })));
    const { r } = await run();
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "PROVIDER_DEADLINE", input_tokens: null, diag: { http_status: null, model: null },
      error_detail: expect.stringContaining("timeout") });
  });

  it("model mismatch: halts before any repair; reported model and usage kept", async () => {
    const { f } = mockFetch(() => json(interaction(OBS, { model: "gemini-other" })));
    const { r } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.status).toBe("HALTED:MODEL_MISMATCH");
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "MODEL_MISMATCH", input_tokens: 1200, diag: { model: "gemini-other" },
      error_detail: "model diminta gemini-3.6-flash, provider melaporkan gemini-other" });
  });

  it("safeErrorDetail bounds length and redacts credentials and blobs", () => {
    expect(safeErrorDetail(`x-goog-api-key: abc123 token=zzz ${"A".repeat(50)} ${"y ".repeat(400)}`)).toMatch(/^x-goog-api-key=\[redacted\] token=\[redacted\] \[redacted-data\]/);
    expect(safeErrorDetail("y ".repeat(1000)).length).toBeLessThanOrEqual(400);
  });
});
