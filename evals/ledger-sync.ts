// Ledger sync between evals/openai-usage.jsonl and the Postgres ledger of the hosted preview (D-61). Same ids both ways:
// import = the JSONL history into mentor_ai_* (idempotent, never counted twice); export = cloud rows not yet in the JSONL,
// appended there (append-only). Before import the target must be the named cloud project, never a local/other database.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ledgerTotals, OPENAI_USAGE_PATH } from "./openai-budget";

type Line = Record<string, unknown> & { kind: string; id: string };
const lines = (path: string): Line[] => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

/** The cloud project must be exactly https://<ref>.supabase.co (no localhost, tunnel or other project). */
export function assertCloudTarget(url: string | undefined, ref: string | undefined) {
  if (!url || !ref || !/^[a-z0-9]{20}$/.test(ref) || new URL(url).origin !== `https://${ref}.supabase.co`)
    throw new Error("Target bukan project Supabase cloud yang ditetapkan (CLOUD_SUPABASE_URL harus https://<CLOUD_SUPABASE_PROJECT_REF>.supabase.co).");
}

/**
 * The cloud budget must start from exactly the same checkpoint as the JSONL: same request count AND same committed USD
 * (finite, within 1e-9). Anything else throws, so no scope/kill switch/API is enabled on a mismatched ledger.
 */
export function assertReconciled(local: { requests: number; committed_usd: number }, cloud: { requests: number; committed_usd: number }) {
  const ok = Number.isInteger(local.requests) && local.requests === cloud.requests
    && Number.isFinite(local.committed_usd) && Number.isFinite(cloud.committed_usd) && Math.abs(cloud.committed_usd - local.committed_usd) < 1e-9;
  if (!ok) throw new Error(`Ledger cloud tidak identik dengan JSONL: lokal ${local.requests} / USD${local.committed_usd}, cloud ${cloud.requests} / USD${cloud.committed_usd}.`);
}

export async function cloudTotals(db: SupabaseClient) {
  const { data, error } = await db.rpc("mentor_ai_state", { p_prefix: "-", p_unit: "-" });
  if (error) throw new Error(error.message);
  return { requests: Number(data.requests), committed_usd: Number(data.committed) };
}

export async function importLedger(db: SupabaseClient, path = OPENAI_USAGE_PATH, batch = 200) {
  const all = lines(path);
  const requests = all.filter((l) => l.kind === "request");
  const usage = all.filter((l) => l.kind === "usage");
  const inserted = { requests: 0, usage: 0 };
  for (let i = 0; i < Math.max(requests.length, usage.length); i += batch) {
    const { data, error } = await db.rpc("mentor_ai_import", { p_requests: requests.slice(i, i + batch), p_usage: [] });
    if (error) throw new Error(error.message);
    inserted.requests += data.requests_inserted;
  }
  for (let i = 0; i < usage.length; i += batch) { // after every request row exists (usage references it)
    const { data, error } = await db.rpc("mentor_ai_import", { p_requests: [], p_usage: usage.slice(i, i + batch) });
    if (error) throw new Error(error.message);
    inserted.usage += data.usage_inserted;
  }
  return { inserted, local: ledgerTotals(path) };
}

/** Rows written by the preview (not imported) and missing from the JSONL, appended with their original line content. */
export async function exportLedger(db: SupabaseClient, path = OPENAI_USAGE_PATH) {
  const have = new Set(lines(path).map((l) => `${l.kind}:${l.id}`));
  const { data: reqs, error: e1 } = await db.from("mentor_ai_requests").select("id, detail").eq("imported", false).order("at");
  const { data: uses, error: e2 } = await db.from("mentor_ai_usage").select("request_id, detail").eq("imported", false).order("at");
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  const add = [...(reqs ?? []).map((r) => r.detail as Line), ...(uses ?? []).map((u) => u.detail as Line)].filter((l) => !have.has(`${l.kind}:${l.id}`));
  for (const l of add) appendFileSync(path, JSON.stringify(l) + "\n");
  return { appended: add.length, local: ledgerTotals(path) };
}
