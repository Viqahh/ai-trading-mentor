// D-61 preview recovery: free-form owner questions on the REVIEWED clear fixture through the real pipeline — preview permit,
// OpenAI SDK + adapter, Postgres budget, observer cache, ta3-p11 tutor prompt, validator and stored provenance. Only fetch is
// mocked: the "model" answers from the DATA it was actually sent (as a model would), the observer returns Sol's stored
// clear.png reading. The questions are the owner's own words; the validator is not relaxed.
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@/mentor/core/config";
import { previewLive } from "@/mentor/core/local-live";
import { createConversation, getPreferences, IMAGE_LIMITS, runTurn, uploadAttachment } from "@/mentor/service";
import { manifestHash } from "../../evals/ta3";

process.loadEnvFile(".env.local");
const realFetch = globalThis.fetch;
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false }, global: { fetch: (...a) => realFetch(...a) } });
const SOL_READING = JSON.parse(readFileSync("evals/reviews/ta3/ta3-2026-10-12T06-57-32-183Z-live.json", "utf8")).results[0].observation;
const cfg = { ...loadConfig({ MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_IMAGE_ENABLED: "true" }), dailyTurnLimit: 1000, dailyImageLimit: 1000 };
let owner: string;
let p: string;
let approvalPath: string;

beforeAll(async () => {
  owner = (await db.auth.admin.listUsers()).data.users.find((u) => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  p = `TEST-${randomUUID().slice(0, 8).toUpperCase()}`;
  await db.from("mentor_ai_scopes").insert({ prefix: p, enabled: true, consented_at: new Date().toISOString(), scope_http: 26, scope_generations: 13, flow_http: { TEXT: 26, IMAGE: 26, CONFIRM: 26 } }); // trial shape
  const n = Number((await db.rpc("mentor_ai_state", { p_prefix: p, p_unit: "-" })).data.requests);
  approvalPath = join(mkdtempSync(join(tmpdir(), "pipe-")), "approval.json");
  writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-14", account_tier: "paid",
    synthetic_inputs_only: true, data_terms_decision: "test approval, synthetic inputs only", model: "gpt-6-luna", reasoning_effort: "low",
    fixtures_manifest_sha256: manifestHash(), allowed_units: [`${p}-TEXT#2`, `${p}-IMAGE#2`, `${p}-CONFIRM#3`], max_requests: n + 1000, max_cost_usd: 1e6,
    price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
    models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] }));
});
afterEach(() => vi.unstubAllGlobals());

type Sent = { kind: "COUNT" | "GENERATE"; model: string; image: boolean; text: string; body: string };
/** OpenAI Responses over fetch: COUNT, then a reply built only from what was sent. */
function mockOpenAI() {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const content = body.input[0].content as { type: string; text?: string }[];
    const s: Sent = { kind: /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE", model: body.model, image: content.some((c) => c.type === "input_image"), text: content[0].text!,
      body: String(init?.body) };
    sent.push(s);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (s.kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 1500 });
    const out = s.image ? SOL_READING : answer(JSON.parse(s.text.split("\n\nOUTPUT SEBELUMNYA")[0]).DATA);
    return json({ id: "r", object: "response", created_at: 1, status: "completed", model: body.model, error: null, incomplete_details: null,
      output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(out), annotations: [] }] }],
      usage: { input_tokens: 1500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1800 } });
  }));
  return sent;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- DATA is the prompt's loose JSON
function answer(d: any) {
  if (!d.image) return { turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [],
    sections: [{ kind: "SUMMARY", text: "Support adalah area harga tempat penurunan sebelumnya sering tertahan; itu bukan jaminan harga akan berbalik.", context_ids: [], evidence_refs: [] }] };
  const ctx = [d.image.context.context_id];
  const label = d.image.confirmed_labels[0];
  const obs = d.image.image_observation_untrusted.observations[0].evidence_ref;
  const sections = label && !label.kind.startsWith("PRICE") // metadata only (qualitative images): no digits in prose
    ? [{ kind: "OBSERVATION", text: "Label timeframe yang kamu konfirmasi dipakai sebagai konteks cuplikan, bukan data live.", context_ids: ctx, evidence_refs: [label.evidence_ref] }]
    : label
    ? [{ kind: "OBSERVATION", text: `Label harga yang kamu konfirmasi pada cuplikan adalah ${label.text}.`, context_ids: ctx, evidence_refs: [label.evidence_ref] },
      { kind: "INTERPRETATION", text: "Price tag biasanya menandai harga candle terakhir pada cuplikan, bukan prediksi arah.", context_ids: ctx, evidence_refs: [obs] }]
    : [{ kind: "OBSERVATION", text: "Pada cuplikan, deretan candle bergerak dari kiri atas ke kanan bawah.", context_ids: ctx, evidence_refs: [obs] }];
  const refs = sections.flatMap((x) => x.evidence_refs);
  return { turn_intent: "NEW_QUESTION", assessment: null, sections, follow_up: null, evidence_refs: refs, annotation_proposals: [], uncertainties: ["Symbol dan timeframe tidak terkonfirmasi."] };
}

describe("preview pipeline: free-form questions on clear.png (fetch-mocked OpenAI)", () => {
  it("trial mix in one conversation: text → 'apa maksudnya ini?' (observer + tutor) → confirm 2257.83 + 'apa maksudnya price tag itu?' (cached) → text again", async () => {
    const env = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_URL: "mentor-abc.vercel.app",
      MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [owner]: p }),
      MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
    const live = previewLive(env, db, { approvalPath })!;
    const deps = { provider: null, cfg, requestId: randomUUID(), live };
    const conv = (await createConversation(db, owner)).conversation_id;
    const att = (await uploadAttachment(db, owner, conv, { mime: "image/png", data: readFileSync("fixtures/ta3/clear.png") }, { ...IMAGE_LIMITS, dailyUploads: 10_000 })).attachment_id;
    const version = async () => (await db.from("mentor_conversations").select("state_version").eq("id", conv).single()).data!.state_version as number;
    const ask = async (message: string, confirmed?: { observation_id: string; label_ids: string[] }, text = false) => runTurn(db, owner, conv, { client_turn_id: randomUUID(),
      expected_state_version: await version(), action: "ASK", message, preferences_revision: (await getPreferences(db, owner)).revision,
      contexts: text ? [] : [{ source_type: "UPLOADED_IMAGE", attachment_id: att, ...(confirmed ? { confirmed } : {}) }] }, deps);

    let sent = mockOpenAI();
    const intro = await ask("apa itu support dalam trading?", undefined, true); // free-form text question in the same trial conversation
    expect([intro.status, sent.map((s) => `${s.kind}:${s.model}`)]).toEqual(["COMPLETED", ["COUNT:gpt-6-luna", "GENERATE:gpt-6-luna"]]);

    sent = mockOpenAI();
    const first = await ask("apa maksudnya ini?");
    expect(sent.map((s) => `${s.kind}:${s.model}`)).toEqual(["COUNT:gpt-6-sol", "GENERATE:gpt-6-sol", "COUNT:gpt-6-luna", "GENERATE:gpt-6-luna"]);
    expect(first.status).toBe("COMPLETED");
    const obsId = first.image!.observation_id!;
    const tutorIn = sent.at(-1)!.text;
    expect(tutorIn).toContain('"evidence_ref":"img:obs-1"');
    expect(tutorIn).not.toMatch(/img:[0-9a-f]{8}-/); // no UUID for the model to copy
    expect(first.image!.evidence.map((e) => e.evidence_ref)).toEqual([`img:${att}:${obsId}:obs-1`]);

    sent = mockOpenAI();
    const tag = SOL_READING.readable_labels.find((l: { kind: string }) => l.kind === "PRICE_TAG");
    const second = await ask("apa maksudnya price tag itu?", { observation_id: obsId, label_ids: [tag.id] });
    expect(sent.map((s) => `${s.kind}:${s.model}`)).toEqual(["COUNT:gpt-6-luna", "GENERATE:gpt-6-luna"]); // observer cache: 0 Sol calls
    expect(second.status).toBe("COMPLETED");
    expect(JSON.parse(sent[1].text).DATA.image.confirmed_labels).toEqual([expect.objectContaining({ evidence_ref: `img:${tag.id}`, text: "2257.83", value: 2257.83 })]);
    expect(second.content!.sections[0].text).toContain("2257.83");
    expect(second.content!.sections[0].evidence_refs).toEqual([`img:${att}:${obsId}:${tag.id}`]);
    expect(second.image!.evidence.find((e) => e.kind === "LABEL")).toMatchObject({ evidence_ref: `img:${att}:${obsId}:${tag.id}`, snapshot_id: att, observation_id: obsId,
      numeric: 2257.83, confirmed: true });

    sent = mockOpenAI();
    expect((await ask("kalau begitu apa bedanya support dan resistance?", undefined, true)).status).toBe("COMPLETED"); // the same flow again
    expect(sent).toHaveLength(2);

    const turns = (await db.from("mentor_turns").select("prompt_version, provider_calls").eq("conversation_id", conv).order("created_at")).data!;
    expect(turns.map((t) => t.prompt_version)).toEqual(["ta2-p11", "ta3-p16", "ta3-p16", "ta2-p11"]);
    const units = (await db.from("mentor_ai_requests").select("unit, http").like("unit", `${p}-%`).order("at")).data!.map((r) => r.unit);
    expect(units).toEqual([...Array(2).fill(`${p}-TEXT#2`), ...Array(4).fill(`${p}-IMAGE#2`), ...Array(2).fill(`${p}-CONFIRM#3`), ...Array(2).fill(`${p}-TEXT#2`)]);
    expect(await live.access(owner)).toMatchObject({ flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: conv, left: { http: 16, generations: 8 } });
  });
});

// D-67 owner app trial: a permitted dataset image (its server-side hash is in the trial approval) through the real preview
// permit, OpenAI SDK (fetch-mocked), Postgres budget and the D-66 qualitative policy. The image is a temporary synthetic PNG —
// no private dataset image is read or committed.
describe("owner app trial (D-67): permitted dataset image, qualitative output, metadata confirmation, refusals before HTTP", () => {
  it("upload → qualitative answer → price confirm refused (0 HTTP) → timeframe confirm → follow-up (cached) → foreign image refused → refresh/access → usage limit", async () => {
    const sharp = (await import("sharp")).default;
    const { pngSha256 } = await import("@/mentor/context/reviewed-image");
    const dataset = await sharp({ create: { width: 320, height: 200, channels: 3, background: { r: 30, g: 60, b: 90 } } }).png().toBuffer();
    const other = await sharp({ create: { width: 320, height: 200, channels: 3, background: { r: 90, g: 60, b: 30 } } }).png().toBuffer();
    const tp = `TRIAL-${randomUUID().slice(0, 8).toUpperCase()}`;
    await db.from("mentor_ai_scopes").insert({ prefix: tp, enabled: true, consented_at: new Date().toISOString(), scope_http: 120, scope_generations: 60,
      flow_http: { TEXT: 40, IMAGE: 48, CONFIRM: 32 }, max_usd: 0.9 });
    const n = Number((await db.rpc("mentor_ai_state", { p_prefix: tp, p_unit: "-" })).data.requests);
    const trialPath = join(mkdtempSync(join(tmpdir(), "trial-")), "approval.json");
    const proposal = JSON.parse(readFileSync("evals/proposals/openai-approval-owner-trial.proposed.json", "utf8"));
    delete proposal._status;
    writeFileSync(trialPath, JSON.stringify({ ...proposal, approved_by: "test", approved_at: "2026-10-16", data_terms_decision: "test approval: synthetic stand-in for a permitted dataset image",
      allowed_image_sha256: [await pngSha256("image/png", dataset)], allowed_units: [`${tp}-TEXT#1`, `${tp}-IMAGE#1`, `${tp}-CONFIRM#1`], max_requests: n + 1000, max_cost_usd: 1e6 })); // local test DB totals differ from cloud
    const env = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_URL: "mentor-abc.vercel.app",
      MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [owner]: tp }),
      MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
    const live = previewLive(env, db, { trialApprovalPath: trialPath, trialPrefix: tp })!;
    const deps = { provider: null, cfg, requestId: randomUUID(), live };
    const conv = (await createConversation(db, owner)).conversation_id;
    const att = (await uploadAttachment(db, owner, conv, { mime: "image/png", data: dataset }, { ...IMAGE_LIMITS, dailyUploads: 10_000 })).attachment_id;
    const version = async () => (await db.from("mentor_conversations").select("state_version").eq("id", conv).single()).data!.state_version as number;
    const ask = async (message: string, img: string | null, confirmed?: { observation_id: string; label_ids: string[] }) => runTurn(db, owner, conv, { client_turn_id: randomUUID(),
      expected_state_version: await version(), action: "ASK", message, preferences_revision: (await getPreferences(db, owner)).revision,
      contexts: img ? [{ source_type: "UPLOADED_IMAGE", attachment_id: img, ...(confirmed ? { confirmed } : {}) }] : [] }, deps);

    const before = await live.access(owner);
    expect(before).toMatchObject({ trial: true, flows: ["TEXT", "IMAGE", "CONFIRM"] });
    expect(before.imageSha256s).toEqual([await (await import("@/mentor/core/local-live")).allowedImageSha256(), await pngSha256("image/png", dataset)]);

    let sent = mockOpenAI();
    const first = await ask("apa yang terlihat di gambar ini?", att); // free-form question, no template
    expect(first.status).toBe("COMPLETED");
    expect(sent.map((x) => `${x.kind}:${x.model}`)).toEqual(["COUNT:gpt-6-sol", "GENERATE:gpt-6-sol", "COUNT:gpt-6-luna", "GENERATE:gpt-6-luna"]);
    expect(sent[3].body).toContain("MODE GAMBAR KUALITATIF");
    const prose = [...first.content!.sections.map((x) => x.text), first.content!.follow_up ?? "", ...first.content!.uncertainties];
    expect(prose.join(" ")).not.toMatch(/\p{N}/u);
    const obsId = first.image!.observation_id!;

    sent = mockOpenAI();
    const tag = SOL_READING.readable_labels.find((l: { kind: string }) => l.kind === "PRICE_TAG");
    const priceErr = await ask("berapa harga di tag itu?", att, { observation_id: obsId, label_ids: [tag.id] }).catch((e) => e);
    expect([priceErr.code, sent.length]).toEqual(["INVALID_INPUT", 0]); // refused before claim / budget / HTTP

    sent = mockOpenAI();
    const tf = SOL_READING.readable_labels.find((l: { kind: string }) => l.kind === "TIMEFRAME");
    const meta = await ask("apa arti timeframe yang saya pilih?", att, { observation_id: obsId, label_ids: [tf.id] });
    expect(meta.status).toBe("COMPLETED");
    expect(sent.map((x) => `${x.kind}:${x.model}`)).toEqual(["COUNT:gpt-6-luna", "GENERATE:gpt-6-luna"]); // observer cache
    expect(meta.image!.evidence.find((e) => e.kind === "LABEL")).toMatchObject({ evidence_ref: `img:${att}:${obsId}:${tf.id}`, text: "1h", numeric: null, confirmed: true });

    sent = mockOpenAI();
    expect((await ask("lalu bagaimana cara membaca pergerakan ini?", att)).status).toBe("COMPLETED"); // follow-up on the same image
    expect(sent).toHaveLength(2);

    const foreign = (await uploadAttachment(db, owner, conv, { mime: "image/png", data: other }, { ...IMAGE_LIMITS, dailyUploads: 10_000 })).attachment_id;
    sent = mockOpenAI();
    const fErr = await ask("jelaskan gambar ini", foreign).catch((e) => e);
    expect([fErr.code, fErr.message, sent.length]).toEqual(["FEATURE_UNAVAILABLE", expect.stringMatching(/gambar yang disetujui untuk uji ini/), 0]);

    const g = await (await import("@/mentor/service")).getConversation(db, owner, conv, null);
    expect(g.images.find((i: { snapshot_id: string }) => i.snapshot_id === att)!.price_confirmable).toBe(false); // refresh: server capability
    const units = (await db.from("mentor_ai_requests").select("unit").like("unit", `${tp}-%`).order("at")).data!.map((r) => r.unit);
    expect(units).toEqual([...Array(4).fill(`${tp}-IMAGE#1`), ...Array(2).fill(`${tp}-CONFIRM#1`), ...Array(2).fill(`${tp}-IMAGE#1`)]);
    expect(await live.access(owner)).toMatchObject({ conversationId: conv, left: { http: 112, generations: 56 } });

    await db.from("mentor_ai_scopes").update({ scope_http: 9 }).eq("prefix", tp); // owner-set cap almost used up
    const capped = await live.access(owner);
    expect(capped.flows).toEqual([]);
    expect(capped.reason).toMatch(/Jatah uji AI nyata .* sudah habis/);
  });
});
