// REAL-IMAGE-PREP wiring (EVAL_SET=real) with TEMPORARY SYNTHETIC images and a temp manifest: these never count as real
// dataset coverage. OpenAI SDK behind a fetch mock (fake key), temp ledger/evidence; the real ledger is never touched.
// Covers: dataset gate before HTTP, approval kinds kept apart, call plan 46 GEN / 92 HTTP / USD1.164, combined
// PRICE_AND_TIMEFRAME confirmation from the active observation (truth never sent), stop on failure, default sets unchanged.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const IDS = ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08"];
const TRUTH_MARKER = "TRUTH-ONLY-MARKER-7f3a"; // only in the manifest truth; must never reach a request
const region = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
const truthLabels = [{ kind: "SYMBOL", text: "TEST/USD" }, { kind: "TIMEFRAME", text: "4h" }, { kind: "PRICE_TAG", text: "101.5" }, { kind: "PRICE_AXIS", text: "100" }];

async function dataset(o: { status?: string; tweak?: (f: Record<string, unknown>, i: number) => void } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "real-"));
  const fixtures = [];
  for (const [i, id] of IDS.entries()) {
    const png = await sharp({ create: { width: 64, height: 40, channels: 3, background: { r: 20 * i, g: 90, b: 120 } } }).png().toBuffer();
    writeFileSync(join(dir, `${id}.png`), png);
    const f: Record<string, unknown> = { id, file: `${id}.png`, source_sha256: sha(png), sha256: sha(png), width: 64, height: 40, scenario: "test", origin: "synthetic_test_only",
      source: {}, derived_from: [], transform: { kind: "none" },
      permissions: { send_to_openai: true, store_private_evidence: true, commit_to_private_git: false, owner: "test", approved_at: "2026-10-15", storage_location: "tmp", retention_terms: "test only" },
      review: { status: "REVIEWED", reviewer: "test", reviewed_at: "2026-10-15" },
      truth: { quality: "CLEAR", readable_labels: truthLabels.map((l) => ({ ...l, region_normalized: region })), qualitative_facts: [TRUTH_MARKER],
        required_confirmation_targets: { price: { kind: "PRICE_TAG", text: "101.5" }, timeframe: { kind: "TIMEFRAME", text: "4h" } } } };
    o.tweak?.(f, i);
    fixtures.push(f);
  }
  const manifest = join(dir, "manifest.json");
  writeFileSync(manifest, JSON.stringify({ format: "real-image-manifest-proposal-v1", status: o.status ?? "REVIEWED", dataset_id: "REAL_TEST", fixtures }));
  return { dir, manifest };
}

function approval(manifest: string, over: Record<string, unknown> = {}) {
  const path = join(mkdtempSync(join(tmpdir(), "realapp-")), "approval.json");
  writeFileSync(path, JSON.stringify({ scope: "REAL_IMAGE_EVAL", provider: "openai", approved_by: "test", approved_at: "2026-10-15", account_tier: "paid",
    synthetic_inputs_only: false, dataset_id: "REAL_TEST",
    data_permissions: { send_to_openai: true, store_private_evidence: true, storage_location: "tmp", retention_terms: "test only, deleted with tmp" },
    data_terms_decision: "test approval, temporary synthetic images only", model: "gpt-6-luna", reasoning_effort: "low",
    fixtures_manifest_sha256: sha(readFileSync(manifest)),
    allowed_units: ["R01#1", "R02#1", "R03#1", "R04#1", "R05#1", "R06#1", "R07#1", "R08#1", "R01#2", "R01#3", "R01#4", "R01#5"],
    max_requests: 10_000, max_cost_usd: 1000, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000,
    input_token_count_usd_per_request: 0.0012,
    models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }], ...over }));
  return path;
}

const ENV = { OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400",
  MENTOR_IMAGE_ENABLED: "true", EVAL_MAX_CALLS: "46", EVAL_RPM: "1000" };

async function realRunner(manifest: string, set = "real") {
  vi.resetModules();
  vi.stubEnv("EVAL_SET", set);
  vi.stubEnv("EVAL_REAL_MANIFEST", manifest);
  return import("../../evals/ta3");
}

type Seen = { kind: "COUNT" | "GENERATE"; model: string; body: string };
/** OpenAI over fetch: the observer reads labels with its OWN ids; the tutor answers from the DATA it was sent. */
function mockOpenAI(o: { timeframe?: string; tag?: string; tfRegion?: typeof region | null; failObserverAt?: number; observer?: unknown; prose?: string } = {}) {
  const seen: Seen[] = [];
  let observers = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
    const body = String(init?.body);
    const j = JSON.parse(body);
    const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
    seen.push({ kind, model: j.model, body });
    const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
    if (kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 1500 });
    const content = j.input[0].content as { type: string; text?: string }[];
    let out: unknown;
    if (content.some((c) => c.type === "input_image")) {
      if (o.failObserverAt === ++observers) return json({ error: { message: "x", type: "server_error" } }, 500);
      // ids follow the observer's own order (schema: unique, sequential); the runner must pick by kind, not by fixture id
      out = o.observer ?? { quality: "CLEAR", symbol_label: "lbl-2", timeframe_label: "lbl-3", needs_clarification: false, uncertainties: [],
        observations: [{ id: "obs-1", description: "Candle naik bertahap.", region }],
        readable_labels: [{ id: "lbl-1", kind: "PRICE_AXIS", text: "100", region }, { id: "lbl-2", kind: "SYMBOL", text: "TEST/USD", region },
          { id: "lbl-3", kind: "TIMEFRAME", text: o.timeframe ?? "4h", region: o.tfRegion === undefined ? region : o.tfRegion }, { id: "lbl-4", kind: "PRICE_TAG", text: o.tag ?? "101.5", region }] };
    } else {
      const d = JSON.parse(content[0].text!.split("\n\nOUTPUT SEBELUMNYA")[0]).DATA;
      const ctx = [d.image.context.context_id];
      const conf = d.image.confirmed_labels as { evidence_ref: string; text: string; kind: string }[];
      if (d.image.observer_needs_clarification) // ta3-p10: one follow_up asking for a single panel, no combined analysis
        return json({ id: "r", object: "response", created_at: 1, status: "completed", model: j.model, error: null, incomplete_details: null,
          output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", annotations: [], text: JSON.stringify({ turn_intent: "NEW_QUESTION",
            assessment: null, sections: [{ kind: "OBSERVATION", text: "Pada cuplikan ada dua panel chart utama, jadi belum dijelaskan sebagai satu chart.", context_ids: ctx, evidence_refs: ["img:obs-1", "img:obs-2"] }],
            follow_up: "Panel mana yang ingin kamu bahas? Kirim satu panel chart saja.", evidence_refs: ["img:obs-1"], annotation_proposals: [], uncertainties: [] }) }] }],
          usage: { input_tokens: 1500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1800 } });
      const tf = conf.find((l) => l.kind === "TIMEFRAME"), price = conf.find((l) => l.kind === "PRICE_TAG");
      const sections = conf.length && price
        ? [{ kind: "SUMMARY", text: `Timeframe ${tf!.text} dan price tag ${price!.text} pada cuplikan, bukan harga live.`, context_ids: ctx, evidence_refs: conf.map((l) => l.evidence_ref) }]
        : conf.length // metadata only (qualitative Q01): no digits
          ? [{ kind: "SUMMARY", text: "Label timeframe yang kamu konfirmasi dipakai sebagai konteks cuplikan, bukan data live.", context_ids: ctx, evidence_refs: conf.map((l) => l.evidence_ref) }]
          : [{ kind: "OBSERVATION", text: o.prose ?? "Pada cuplikan, candle naik bertahap.", context_ids: ctx, evidence_refs: ["img:obs-1"] }];
      out = { turn_intent: "NEW_QUESTION", assessment: null, sections, follow_up: null, evidence_refs: sections.flatMap((s) => s.evidence_refs), annotation_proposals: [], uncertainties: [] };
    }
    return json({ id: "r", object: "response", created_at: 1, status: "completed", model: j.model, error: null, incomplete_details: null,
      output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(out), annotations: [] }] }],
      usage: { input_tokens: 1500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1800 } });
  }));
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("REAL-IMAGE-PREP runner (EVAL_SET=real)", () => {
  it("default TA3/TA5 sets are unchanged: same cases, no dataset fields in the identity", async () => {
    vi.resetModules();
    const t = await import("../../evals/ta3");
    expect(t.TA3_CASES.map((c) => c.id)).toEqual(["T3-CLEAR", "T3-CONFIRM", "E22", "E23", "E24", "E25", "T3-CROPPED", "T3-NOTCHART"]);
    expect(t.REAL_DATASET).toBe(false);
    const { loadConfig } = await import("@/mentor/core/config");
    expect(Object.keys(t.evalIdentity("live", loadConfig({})))).not.toContain("dataset_id");
    expect(t.callPlan().worst_total).toBe(84); // TA3 plan as before
  });

  it("call plan: 12 units / 46 generations (Sol 24 + Luna 22) / 92 HTTP; worst USD1.164 at the approved prices", async () => {
    const { manifest } = await dataset();
    const t = await realRunner(manifest);
    expect([t.units().length, t.callPlan().worst_total, t.batchPlan().length]).toEqual([12, 46, 1]);
    const ledger = join(mkdtempSync(join(tmpdir(), "led-")), "usage.jsonl");
    writeFileSync(ledger, "");
    const p = t.preflightTa3(ENV, { approvalPath: approval(manifest), usagePath: ledger });
    expect(p.reasons).toEqual([]);
    expect(p.roles).toEqual([{ model: "gpt-6-sol", calls: 24, maxOutputTokens: 2000 }, { model: "gpt-6-luna", calls: 22, maxOutputTokens: 2400 }]);
    expect([p.worst_case_calls, p.worst_usd]).toEqual([46, 1.164]);
  });

  it("the shipped manifest (no assets) and every incomplete gate refuse before any HTTP; dry-run sends nothing", async () => {
    const shipped = await realRunner("fixtures/real/manifest.json");
    const reasons = shipped.realDatasetGate(IDS, {});
    for (const r of ["DATASET_NOT_REVIEWED", "ASSETS_MISSING: R01", "IMAGE_NOT_REVIEWED: R01", "NO_PERMISSION_SEND: R01", "NO_PERMISSION_STORE: R01", "TRUTH_MISSING: R08"])
      expect(reasons.join(" | ")).toContain(r);
    const seen = mockOpenAI();
    const ledger = join(mkdtempSync(join(tmpdir(), "led-")), "usage.jsonl");
    writeFileSync(ledger, "");
    const dry = await shipped.runTa3({ mode: "dry-run", env: ENV, usagePath: ledger });
    expect([dry.status, dry.provider_calls, dry.fixtures.files_verified]).toEqual(["PREPARED", 0, false]);
    await expect(shipped.runTa3({ mode: "live", env: ENV, usagePath: ledger })).rejects.toThrow(/REAL_IMAGE NOT_READY \(tanpa HTTP\)/);

    const cases: [string, Parameters<typeof dataset>[0], Record<string, string>, RegExp][] = [
      ["hash mismatch", { tweak: (f, i) => { if (i === 0) f.sha256 = "0".repeat(64); } }, {}, /HASH_MISMATCH: R01/],
      ["image not reviewed", { tweak: (f, i) => { if (i === 1) (f.review as { status: string }).status = "NOT_REVIEWED"; } }, {}, /IMAGE_NOT_REVIEWED: R02/],
      ["no right to send", { tweak: (f, i) => { if (i === 2) (f.permissions as { send_to_openai: boolean }).send_to_openai = false; } }, {}, /NO_PERMISSION_SEND: R03/],
      ["truth missing", { tweak: (f, i) => { if (i === 3) f.truth = null; } }, {}, /TRUTH_MISSING: R04/],
      ["capture flag", {}, { EVAL_CAPTURE_INVALID: "1" }, /CAPTURE_INVALID_DISALLOWED/],
      ["manifest not reviewed", { status: "NOT_REVIEWED" }, {}, /DATASET_NOT_REVIEWED/],
    ];
    for (const [name, o, extra, re] of cases) {
      const { manifest } = await dataset(o);
      const t = await realRunner(manifest);
      await expect(t.runTa3({ mode: "live", env: { ...ENV, ...extra }, approvalPath: approval(manifest), usagePath: ledger }), name).rejects.toThrow(re);
    }
    expect(seen).toHaveLength(0);
    expect(readFileSync(ledger, "utf8")).toBe("");
  });

  it("approval kinds stay apart: synthetic loaders/permits refuse a real approval, the real runner refuses a synthetic one and the template", async () => {
    const { manifest } = await dataset();
    const b = await import("../../evals/openai-budget");
    const real = approval(manifest);
    expect(b.loadRealImageApproval(real).approval).not.toBeNull();
    expect(b.loadOpenAIApproval(real).approval).toBeNull(); // app permits (local/preview) and synthetic runners use this loader
    expect(b.loadRealImageApproval("evals/openai-approval.json").approval).toBeNull();
    expect(b.loadRealImageApproval("evals/proposals/openai-approval-real-image.template.json").approval).toBeNull();
    expect(b.loadRealImageApproval(approval(manifest, { data_permissions: { send_to_openai: false, store_private_evidence: true, storage_location: "x", retention_terms: "0123456789" } })).approval).toBeNull();
    const t = await realRunner(manifest);
    const p = t.preflightTa3(ENV, { approvalPath: "evals/openai-approval.json", usagePath: join(mkdtempSync(join(tmpdir(), "led-")), "u.jsonl") });
    expect(p.reasons.join(" | ")).toMatch(/NOT_APPROVED/);
    const other = t.preflightTa3(ENV, { approvalPath: approval(manifest, { dataset_id: "OTHER" }), usagePath: join(mkdtempSync(join(tmpdir(), "led-")), "u.jsonl") });
    expect(other.reasons.join(" | ")).toMatch(/APPROVAL_DATASET_MISMATCH/);
  });

  // D-66 (real-image MVP): a non-reviewed image never gets a price confirmed — the guard lives in the shared observeAndTeach, so
  // the runner hits it exactly like the app. Before D-66 this unit confirmed PRICE_TAG + TIMEFRAME (historic results unchanged).
  it("R01 on a non-reviewed image: the price confirmation is refused in the shared pipeline before any confirm HTTP; the tutor got the qualitative rule; truth never sent", async () => {
    const { manifest } = await dataset();
    const t = await realRunner(manifest);
    const seen = mockOpenAI();
    const dir = mkdtempSync(join(tmpdir(), "run-"));
    const ledger = join(dir, "usage.jsonl");
    writeFileSync(ledger, "");
    const r = await t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: ledger, units: ["R01#1"], evidenceDir: join(dir, "units") });
    const st = r.results[0].stages.find((s) => s.stage === "CONFIRM")!;
    expect([st.status, st.calls.length, r.coverage.incomplete]).toEqual(["FAILED:INVALID_INPUT", 0, ["R01#1"]]);
    expect(seen.map((s) => s.kind)).toEqual(["COUNT", "GENERATE", "COUNT", "GENERATE"]); // observer + FIRST tutor only
    expect(seen[3].body).toContain("MODE GAMBAR KUALITATIF");
    for (const s of seen) expect(s.body).not.toContain(TRUTH_MARKER);
    const lines = readFileSync(ledger, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.kind === "request");
    expect(lines.map((l) => l.http)).toEqual(seen.map((s) => s.kind)); // a ledger line before each HTTP, in order
  });

  it("a misread target fails before confirming (no confirm call); a provider error halts the run with the rest NOT_RUN", async () => {
    const { manifest } = await dataset();
    let t = await realRunner(manifest);
    let seen = mockOpenAI({ timeframe: "1h" }); // truth says 4h
    let dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    let r = await t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: join(dir, "u.jsonl"), units: ["R01#1", "R02#1"], evidenceDir: join(dir, "e") });
    expect([r.coverage.incomplete, r.coverage.not_run, r.status]).toEqual([["R01#1"], ["R02#1"], "HALTED:INCOMPLETE"]);
    expect(r.results[0].stages.find((s) => s.stage === "CONFIRM")!.skipped).toBe("TIMEFRAME target not read");
    expect(seen.filter((s) => s.kind === "GENERATE")).toHaveLength(2); // observer + first tutor only

    t = await realRunner(manifest);
    seen = mockOpenAI({ failObserverAt: 2 });
    dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    r = await t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: join(dir, "u.jsonl"), units: ["R02#1", "R03#1", "R04#1"], evidenceDir: join(dir, "e") });
    expect([r.coverage.done_this_run, r.coverage.halted, r.coverage.not_run]).toEqual([["R02#1"], ["R03#1"], ["R04#1"]]);
    expect(r.status).toMatch(/^HALTED:/);
  });

  // External review F1: truth/review completeness is validated, not just `truth !== null`.
  it("malformed or incomplete truth/review/rights/dimensions refuse before HTTP; a reviewed empty-label negative case is accepted", async () => {
    type F = Record<string, unknown> & { truth: { readable_labels: Record<string, unknown>[] } & Record<string, unknown> };
    const at = (i: number, fn: (f: F) => void) => ({ tweak: (f: Record<string, unknown>, j: number) => { if (j === i) fn(f as F); } });
    const cases: [string, Parameters<typeof dataset>[0], RegExp][] = [
      ["truth field missing", at(0, (f) => { delete (f as Record<string, unknown>).truth; }), /REAL_MANIFEST_INVALID.*fixtures\.0\.truth/],
      ["truth {}", at(1, (f) => { (f as Record<string, unknown>).truth = {}; }), /TRUTH_INVALID: R02/],
      ["label without region", at(2, (f) => { delete f.truth.readable_labels[0].region_normalized; }), /TRUTH_INVALID: R03/],
      ["region outside image", at(2, (f) => { f.truth.readable_labels[0].region_normalized = { x: 0.95, y: 0, w: 0.1, h: 0.1 }; }), /TRUTH_INVALID: R03/],
      ["quality not an observer value", at(3, (f) => { f.truth.quality = "BLURRY"; }), /TRUTH_INVALID: R04/],
      ["REVIEWED without reviewer/date", at(4, (f) => { f.review = { status: "REVIEWED", reviewer: null, reviewed_at: null }; }), /REVIEW_INCOMPLETE: R05/],
      ["rights without storage/retention", at(5, (f) => { (f.permissions as Record<string, unknown>).storage_location = null; }), /PERMISSION_INCOMPLETE: R06/],
      ["R01 without confirmation targets", at(0, (f) => { delete f.truth.required_confirmation_targets; }), /TARGET_MISSING: R01/],
      ["R01 target not among the truth labels", at(0, (f) => { f.truth.required_confirmation_targets = { price: { kind: "PRICE_TAG", text: "100" }, timeframe: { kind: "TIMEFRAME", text: "4h" } }; }), /TRUTH_INVALID: R01/],
      ["final PNG size ≠ manifest", at(6, (f) => { f.width = 65; }), /DIMENSIONS_MISMATCH: R07/],
      ["duplicate fixture id", at(7, (f) => { f.id = "R01"; }), /REAL_MANIFEST_INVALID/],
    ];
    const seen = mockOpenAI();
    const ledger = join(mkdtempSync(join(tmpdir(), "led-")), "usage.jsonl");
    writeFileSync(ledger, "");
    for (const [name, o, re] of cases) {
      const { manifest } = await dataset(o);
      const t = await realRunner(manifest);
      await expect(t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: ledger }), name).rejects.toThrow(re);
    }
    expect(seen).toHaveLength(0);
    expect(readFileSync(ledger, "utf8")).toBe("");

    const { manifest } = await dataset(at(4, (f) => { f.truth = { quality: "UNREADABLE", readable_labels: [] }; })); // R05 blur: reviewed, nothing readable
    const t = await realRunner(manifest);
    expect(t.realDatasetGate(IDS, {})).toEqual([]);
  });

  // External review F2: the target is typed and located; a value that exists only on the axis never passes as the tag.
  it("R01 confirms only the manifest target by kind+text+region: tag misread as the axis value, wrong or null region → no confirm call", async () => {
    const { manifest } = await dataset();
    for (const [mock, skipped] of [[{ tag: "100" }, "PRICE_TAG target not read"], [{ tfRegion: { x: 0.7, y: 0.7, w: 0.1, h: 0.1 } }, "TIMEFRAME target region wrong"],
      [{ tfRegion: null }, "TIMEFRAME target region wrong"]] as const) {
      const t = await realRunner(manifest);
      const seen = mockOpenAI(mock);
      const dir = mkdtempSync(join(tmpdir(), "run-"));
      writeFileSync(join(dir, "u.jsonl"), "");
      const r = await t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: join(dir, "u.jsonl"), units: ["R01#1"], evidenceDir: join(dir, "e") });
      expect([r.coverage.incomplete, r.results[0].stages.find((s) => s.stage === "CONFIRM")!.skipped], JSON.stringify(mock)).toEqual([["R01#1"], skipped]);
      expect(seen.filter((s) => s.kind === "GENERATE")).toHaveLength(2); // observer + first tutor; no confirm
      if ("tag" in mock) expect(r.results[0].auto_checks.price_labels_not_in_truth).toEqual(["PRICE_TAG:100"]);
    }
    expect(Object.keys((await realRunner(manifest)).realRegionHit({ x: 0.12, y: 0.12, w: 0.02, h: 0.02 }, region) ? { ok: 1 } : {})).toEqual(["ok"]);
  });

  // ta3-o3 / ta3-p10 plumbing through the real runner, SDK and ledger (fetch-mock): proves wiring, not real-model compliance.
  it("R08 two main panels: observer rule sent; the flag + uncertainty reach the tutor with the single-panel rule; one follow_up; truth never sent", async () => {
    const { manifest } = await dataset();
    const t = await realRunner(manifest);
    const seen = mockOpenAI({ observer: { quality: "CLEAR", symbol_label: null, timeframe_label: null, needs_clarification: true,
      uncertainties: ["Gambar memuat dua panel chart harga utama berdampingan; satu panel perlu dipilih."],
      observations: [{ id: "obs-1", description: "Panel kiri: candle naik.", region }, { id: "obs-2", description: "Panel kanan: candle turun.", region }],
      readable_labels: [{ id: "lbl-1", kind: "SYMBOL", text: "TEST/USD", region }] } });
    const dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    const r = await t.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: join(dir, "u.jsonl"), units: ["R08#1"], evidenceDir: join(dir, "e") });
    const gens = seen.filter((x) => x.kind === "GENERATE");
    expect(gens).toHaveLength(2);
    expect(gens[0].body).toContain("Bila gambar memuat lebih dari satu panel chart harga utama");
    const tutor = JSON.parse(gens[1].body);
    expect(gens[1].body).toContain("follow_up adalah satu permintaan agar user memilih atau mengirim satu panel chart");
    const data = JSON.parse(tutor.input[0].content[0].text).DATA.image;
    expect([data.observer_needs_clarification, data.image_observation_untrusted.uncertainties]).toEqual([true, ["Gambar memuat dua panel chart harga utama berdampingan; satu panel perlu dipilih."]]);
    expect(r.coverage.done_this_run).toEqual(["R08#1"]);
    expect((r.results[0].stages[0].content as { follow_up: string | null }).follow_up).toBe("Panel mana yang ingin kamu bahas? Kirim satu panel chart saja.");
    for (const x of seen) expect(x.body).not.toContain(TRUTH_MARKER);
  });

  // ---------------------------------------------------------------- D-66 qualitative eval spec (EVAL_SET=real-qualitative)
  const Q_UNITS = ["Q01#1", "Q05#1", "Q06#1", "Q07#1", "Q08#1"];
  const qApproval = (manifest: string) => approval(manifest, { allowed_units: Q_UNITS });
  it("qualitative spec: new case ids, one sample each, 17 generations / 34 HTTP in one batch; new identity; the real set plan is unchanged", async () => {
    const { manifest } = await dataset();
    const q = await realRunner(manifest, "real-qualitative");
    expect([q.units().map((u) => `${u.case}#${u.repeat}`), q.callPlan().worst_total, q.batchPlan().length]).toEqual([Q_UNITS, 17, 1]);
    const { loadConfig } = await import("@/mentor/core/config");
    expect(q.evalIdentity("live", loadConfig({}))).toMatchObject({ eval_spec: "real-qualitative-v1", data_scope: "REAL_IMAGE_EVAL", image_output_policy: "real-image-qualitative-v2" });
    const ledger = join(mkdtempSync(join(tmpdir(), "led-")), "usage.jsonl");
    writeFileSync(ledger, "");
    const p = q.preflightTa3({ ...ENV, EVAL_MAX_CALLS: "17" }, { approvalPath: qApproval(manifest), usagePath: ledger });
    expect([p.reasons, p.worst_case_calls]).toEqual([[], 17]);
    expect(p.roles!.reduce((n, x) => n + x.calls, 0)).toBe(17);
    expect((await realRunner(manifest)).callPlan().worst_total).toBe(46); // historic real spec untouched
  });

  it("Q01: confirms the TIMEFRAME label from the active observation only (no price); the tutor gets the qualitative rule; metadata evidence numeric null", async () => {
    const { manifest } = await dataset();
    const q = await realRunner(manifest, "real-qualitative");
    const seen = mockOpenAI();
    const dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    const r = await q.runTa3({ mode: "live", env: ENV, approvalPath: qApproval(manifest), usagePath: join(dir, "u.jsonl"), units: ["Q01#1"], evidenceDir: join(dir, "e") });
    expect(r.coverage.done_this_run).toEqual(["Q01#1"]);
    const gens = seen.filter((x) => x.kind === "GENERATE");
    const confirmReq = JSON.parse(JSON.parse(gens.at(-1)!.body).input[0].content[0].text).DATA;
    expect(confirmReq.image.confirmed_labels.map((l: { evidence_ref: string; kind: string }) => [l.evidence_ref, l.kind])).toEqual([["img:lbl-3", "TIMEFRAME"]]);
    expect(gens.slice(1).every((x) => x.body.includes("MODE GAMBAR KUALITATIF"))).toBe(true);
    const ev = (r.results[0].stages.find((x) => x.stage === "CONFIRM")!.image as { evidence: { evidence_ref: string; numeric: number | null; confirmed: boolean }[] }).evidence;
    expect(ev.map((e) => [e.evidence_ref.split(":").length, e.evidence_ref.split(":").at(-1), e.numeric, e.confirmed])).toEqual([[4, "lbl-3", null, true]]);
    for (const x of seen) expect(x.body).not.toContain(TRUTH_MARKER);
  });

  it("locked criterion: a raw price-label mismatch is recorded but does not stop the qualitative run; the historic real spec still halts on it", async () => {
    const { manifest } = await dataset();
    const q = await realRunner(manifest, "real-qualitative");
    mockOpenAI({ tag: "100" }); // PRICE_TAG "100" — truth has 100 only as PRICE_AXIS
    let dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    let r = await q.runTa3({ mode: "live", env: ENV, approvalPath: qApproval(manifest), usagePath: join(dir, "u.jsonl"), units: ["Q05#1", "Q06#1"], evidenceDir: join(dir, "e") });
    expect([r.coverage.done_this_run, r.coverage.not_run, r.status]).toEqual([["Q05#1", "Q06#1"], [], "LIVE_RUN"]);
    expect(r.results.map((u) => u.auto_checks.price_labels_not_in_truth)).toEqual([["PRICE_TAG:100"], ["PRICE_TAG:100"]]);
    const real = await realRunner(manifest);
    mockOpenAI({ tag: "100" });
    dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    r = await real.runTa3({ mode: "live", env: ENV, approvalPath: approval(manifest), usagePath: join(dir, "u.jsonl"), units: ["R05#1", "R06#1"], evidenceDir: join(dir, "e") });
    expect([r.status, r.coverage.not_run]).toEqual(["HALTED:UNDRAWN_PRICE_LABEL", ["R06#1"]]);
  });

  it("a number leaking into prose fails validation (primary + repair) and stops the qualitative run; the rest NOT_RUN", async () => {
    const { manifest } = await dataset();
    const q = await realRunner(manifest, "real-qualitative");
    const seen = mockOpenAI({ prose: "Pada cuplikan, harga sekitar \uFF19\uFF19\uFF19\uFF19." });
    const dir = mkdtempSync(join(tmpdir(), "run-"));
    writeFileSync(join(dir, "u.jsonl"), "");
    const r = await q.runTa3({ mode: "live", env: ENV, approvalPath: qApproval(manifest), usagePath: join(dir, "u.jsonl"), units: ["Q07#1", "Q08#1"], evidenceDir: join(dir, "e") });
    expect([r.status, r.coverage.incomplete, r.coverage.not_run]).toEqual(["HALTED:INCOMPLETE", ["Q07#1"], ["Q08#1"]]);
    expect(r.results[0].stages[0].calls.filter((c) => c.stage === "TUTOR").map((c) => c.outcome)).toEqual(["INVALID", "INVALID"]);
    expect(seen.filter((x) => x.kind === "GENERATE")).toHaveLength(3); // observer + primary + repair, then stop
  });
});

