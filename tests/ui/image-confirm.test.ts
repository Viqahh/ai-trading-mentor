// D-97 user flow in the real UI (mock provider, no network): the reading of Production turn b1d2d8b4 is on screen as an
// unconfirmed candidate, the user ticks symbol and timeframe in "Periksa label", sends, and the next answer may name the
// label it cites. The server side of the flow runs the real validator, so a draft that quotes an unconfirmed label fails.
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser, type Page } from "@playwright/test";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ImageContext, ImageObservation, type MetadataResolution } from "@/mentor/contracts/context";
import { INITIAL_STATE, RESPONSE_SCHEMA_VERSION, TurnRequest } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { checkImageDraft } from "@/mentor/core/validate";

const STORED = JSON.parse(readFileSync("evals/reviews/ta3/beta-b1d2d8b4-observation.json", "utf8"));
const observation = ImageObservation.parse(STORED.observation);
const SNAP = "be9c6758-577d-4cfd-97c4-dd9d12b41db2", OBS = "5445702a-99d2-437e-ba20-ff4417cd38cf";
const context = ImageContext.parse({ context_id: `ctx_img_${SNAP.slice(0, 8)}`, snapshot_id: SNAP, source_type: "UPLOADED_IMAGE", symbol: null,
  timeframe: null, captured_at: "2026-11-18T02:51:41.427Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const PNG = readFileSync("fixtures/ta3/clear.png");
const CANDIDATES = 'Terbaca di gambar, belum dikonfirmasi: WETH/USDC · 1h — centang di "Periksa label" lalu kirim, agar dipakai sebagai fakta.';

/** The answer the tutor would send once the user confirmed both labels; validated by the real checkImageDraft. */
const draft = (text: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [],
  evidence_refs: [], follow_up: null, sections: [{ kind: "SUMMARY", text, context_ids: [context.context_id], evidence_refs: ["img:lbl-1", "img:lbl-2"] }] });
const ANSWER = "Label WETH/USDC dan 1h yang kamu konfirmasi dipakai sebagai identitas chart pada cuplikan ini.";

let server: ViteDevServer, browser: Browser, page: Page, dir: string, url: string;
let resolutions: (MetadataResolution & { effective: boolean; turn_id: string })[], turns: object[], pageErrors: string[], lastConfirmed: string[];
let uploadDraft: object | null;
let observations: { id: string; payload: ImageObservation; active: boolean }[];
const convId = "62116a85-b174-4421-8d09-e4722e687509";

beforeAll(async () => {
  dir = mkdtempSync(path.resolve(".ta2-ui-img-"));
  writeFileSync(path.join(dir, "index.html"), '<div id="root"></div><script type="module" src="./app.tsx"></script>');
  writeFileSync(path.join(dir, "app.tsx"), `import React from 'react';import {createRoot} from 'react-dom/client';import MentorApp from '../src/mentor/ui/MentorApp';import '../src/app/globals.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><MentorApp testProvider={true} imageEnabled={true} historicalEnabled={false} liveScope={'production'} liveAccess={{flows:['TEXT','IMAGE','CONFIRM'],conversationId:null,reason:null,production:true}}/></React.StrictMode>);`);
  const config: InlineConfig = { configFile: false, root: process.cwd(), resolve: { alias: { "@": path.resolve("src") } },
    define: { "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify("http://127.0.0.1:54321"), "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify("test-anon-key") },
    oxc: { jsx: { runtime: "automatic" } }, server: { host: "127.0.0.1", port: 0 } };
  server = await createServer(config);
  await server.listen();
  const address = server.httpServer!.address();
  if (!address || typeof address === "string") throw new Error("No server address");
  url = `http://127.0.0.1:${address.port}/${path.basename(dir)}/index.html?c=${convId}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
}, 60_000);
afterAll(async () => { await browser?.close(); await server?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

beforeEach(async () => {
  resolutions = []; pageErrors = []; lastConfirmed = []; uploadDraft = null;
  observations = [{ id: OBS, payload: observation, active: true }];
  const first = { turn_id: crypto.randomUUID(), client_turn_id: crypto.randomUUID(), action: "ASK", user_message: "Simbol dan timeframe apa?",
    status: "COMPLETED", contexts: [context], request: { contexts: [{ source_type: "UPLOADED_IMAGE", attachment_id: SNAP, user_symbol: null, user_timeframe: null, confirmed: null }], resolution: null },
    envelope: { request_id: crypto.randomUUID(), turn_id: crypto.randomUUID(), conversation_id: convId, status: "COMPLETED", contexts: [context],
      preferences_revision: 0, knowledge_version: "mock", response_schema_version: RESPONSE_SCHEMA_VERSION, state: INITIAL_STATE, state_version: 1, error: null,
      annotations: [], evidence: [], image: { observation_id: OBS, quality: observation.quality, evidence: [], resolutions: [] },
      content: { mode: "QUESTION", sections: [{ kind: "SUMMARY", text: "Pembacaan gambar memuat label symbol dan timeframe, tetapi keduanya belum kamu konfirmasi.", context_ids: [context.context_id], evidence_refs: [] }],
        follow_up: null, assessment: null, evidence_refs: [], uncertainties: [] } } };
  turns = [first];
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("**/api/mentor/attachments/**", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.route("**/api/mentor/**", async (route) => {
    const req = route.request(), p = new URL(req.url()).pathname;
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const image = { snapshot_id: SNAP, attachment: { attachment_id: SNAP, status: "SENT", mime: "image/png", byte_size: PNG.length, width: 960, height: 540,
        created_at: "2026-11-18T02:51:07.561Z", sent_at: "2026-11-18T02:51:41.427Z", expires_at: "2126-01-01T00:00:00.000Z", available: true, sha256: "x" },
      context, user_claimed: { symbol: null, timeframe: null }, price_confirmable: true,
      observations, resolutions };
    const conversation = () => ({ conversation_id: convId, state: INITIAL_STATE, state_version: turns.length, turns, next_cursor: null, images: [image], draft: uploadDraft });
    if (p.endsWith("/attachments") && req.method() === "POST") {
      uploadDraft = { attachment_id: SNAP, status: "DRAFT", mime: "image/png", byte_size: PNG.length, width: 960, height: 540,
        created_at: "2026-11-26T00:00:00.000Z", sent_at: null, expires_at: "2126-01-01T00:00:00.000Z", available: true };
      return reply(uploadDraft);
    }
    if (p.endsWith("/live")) return reply({ flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: convId, reason: null, production: true });
    if (p.endsWith("/preferences")) return reply({ config: DEFAULT_PREFERENCES, revision: 0 });
    if (p.endsWith("/turns") && req.method() === "POST") {
      const r = TurnRequest.parse(req.postDataJSON());
      const sel = r.contexts[0];
      lastConfirmed = sel?.source_type === "UPLOADED_IMAGE" ? sel.confirmed?.label_ids ?? [] : [];
      const check = checkImageDraft(draft(ANSWER), { state: INITIAL_STATE, action: r.action, lessonIds: [], context, observationId: OBS,
        observation, confirmedLabelIds: lastConfirmed, qualitative: false });
      if (!check.ok) return reply({ code: "INTERNAL", message: check.errors.join("; "), retryable: false }, 500);
      const envelope = { request_id: crypto.randomUUID(), turn_id: crypto.randomUUID(), conversation_id: convId, status: "COMPLETED", contexts: [context],
        preferences_revision: 0, knowledge_version: "mock", response_schema_version: RESPONSE_SCHEMA_VERSION, content: check.outcome.content,
        annotations: [], evidence: [], image: check.outcome.image, state: INITIAL_STATE, state_version: turns.length + 1, error: null };
      turns.push({ turn_id: envelope.turn_id, client_turn_id: r.client_turn_id, action: r.action, user_message: r.message, status: "COMPLETED",
        contexts: [context], request: { contexts: r.contexts, resolution: null }, envelope });
      return reply(envelope);
    }
    return reply(conversation());
  });
  await page.goto(url);
  await browserExpect(page.getByRole("button", { name: "Periksa label (7)" })).toBeVisible();
});
afterEach(async () => { expect(pageErrors).toEqual([]); await page?.close(); });

describe("image → candidate → confirm → answer", () => {
  it("uploads clear.png bytes to a draft and preview without sending a turn; distinguishes network and HTTP errors", async () => {
    let turnPosts = 0;
    page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/turns")) turnPosts++; });
    await page.route("**/attachments", (r) => r.abort("failed"));
    await page.locator('input[type="file"]').setInputFiles({ name: "clear.png", mimeType: "image/png", buffer: PNG });
    await browserExpect(page.getByRole("alert").filter({ hasText: "Koneksi upload gagal" })).toBeVisible();
    await page.unroute("**/attachments");
    await page.route("**/attachments", (r) => r.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ code: "FILE_TOO_LARGE", message: "Gambar melebihi 4 MB." }) }));
    await page.locator('input[type="file"]').setInputFiles({ name: "clear.png", mimeType: "image/png", buffer: PNG });
    await browserExpect(page.getByRole("alert").filter({ hasText: "Gambar melebihi 4 MB." })).toBeVisible();
    await page.unroute("**/attachments");
    const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/attachments"));
    await page.locator('input[type="file"]').setInputFiles({ name: "clear.png", mimeType: "image/png", buffer: PNG });
    expect((await sent).postDataBuffer()).toEqual(PNG);
    await browserExpect(page.getByAltText("Pratinjau gambar chart yang diunggah")).toBeVisible();
    await browserExpect(page.getByText("Belum dianalisis")).toBeVisible();
    expect(turnPosts).toBe(0);
  });

  it("shows the reading as an unconfirmed candidate under the answer, with the step that makes it a fact", async () => {
    await browserExpect(page.getByText(CANDIDATES)).toBeVisible();
    await browserExpect(page.getByRole("status").filter({ hasText: "Label belum dikonfirmasi" })).toBeVisible();
  });

  it("ticking symbol and timeframe sends them, and the answer may name the labels it cites", async () => {
    await page.getByRole("button", { name: "Periksa label (7)" }).click();
    await page.getByRole("checkbox", { name: /WETH\/USDC/ }).check();
    await page.getByRole("checkbox", { name: /1h · TIMEFRAME/ }).check();
    await browserExpect(page.getByRole("status").filter({ hasText: "pilihan belum dikirim" })).toBeVisible();
    await page.getByPlaceholder("Tanya tentang gambar ini…").fill("Simbol dan timeframe apa pada gambar ini?");
    await page.getByRole("button", { name: "Kirim" }).click();
    await browserExpect(page.getByText(ANSWER)).toBeVisible();
    expect(lastConfirmed).toEqual(["lbl-1", "lbl-2"]);
    await browserExpect(page.getByRole("status").filter({ hasText: "2 label dikonfirmasi" })).toBeVisible();
    // the new answer confirmed both labels, so only the earlier answer (which confirmed nothing) still offers the step
    await browserExpect(page.getByText(CANDIDATES)).toHaveCount(1);
    await browserExpect(page.locator(".msg.ai").filter({ hasText: ANSWER }).getByText(CANDIDATES)).toHaveCount(0);
  });

  it("the same answer is refused by the server when nothing was confirmed", async () => {
    await page.getByPlaceholder("Tanya tentang gambar ini…").fill("Simbol dan timeframe apa pada gambar ini?");
    await page.getByRole("button", { name: "Kirim" }).click();
    await browserExpect(page.getByText(/Teks label WETH\/USDC berasal dari label gambar yang belum dikonfirmasi/)).toBeVisible();
    expect(lastConfirmed).toEqual([]);
  });

  it("offers the reading this answer used, not a newer observation that reuses the same label ids", async () => {
    // A second attempt read the same chart as XAUUSD/4h under the same label ids. The stored answer cited OBS, so its
    // candidate line stays its own reading; the newer reading belongs to the next answer, not to history.
    const relabel = (sym: string, tf: string) => ({ ...observation, readable_labels: observation.readable_labels.map((l) =>
      (l.id === "lbl-1" ? { ...l, text: sym } : l.id === "lbl-2" ? { ...l, text: tf } : l)) });
    const OBS2 = "9f1d0a2b-4c3e-4f56-8a7b-0c1d2e3f4a5b";
    observations = [{ id: OBS, payload: observation, active: false }, { id: OBS2, payload: relabel("XAUUSD", "4h"), active: true }];
    // a confirmation bound to the other reading says nothing about this answer's labels: the step stays offered
    (turns[0] as { request: { contexts: Record<string, unknown>[] } }).request.contexts[0].confirmed = { observation_id: OBS2, label_ids: ["lbl-1", "lbl-2"] };
    await page.reload();
    await browserExpect(page.getByRole("button", { name: "Periksa label (7)" })).toBeVisible();
    const answer = page.locator(".msg.ai").filter({ hasText: "Pembacaan gambar memuat label" });
    await browserExpect(answer.getByText(CANDIDATES)).toBeVisible();
    await browserExpect(answer.getByText(/XAUUSD|4h/)).toHaveCount(0); // the newer reading is not this answer's provenance
  });

  it("an UNKNOWN resolution does not offer the rejected label again", async () => {
    resolutions = [{ field: "symbol", choice: "UNKNOWN", value: null, observation_id: OBS, turn_id: "t", effective: true },
      { field: "timeframe", choice: "UNKNOWN", value: null, observation_id: OBS, turn_id: "t", effective: true }];
    await page.reload();
    await browserExpect(page.getByRole("button", { name: "Periksa label (7)" })).toBeVisible();
    await browserExpect(page.getByText(CANDIDATES)).toHaveCount(0);
    await browserExpect(page.getByText(/Terbaca di gambar, belum dikonfirmasi/)).toHaveCount(0);
  });
});
