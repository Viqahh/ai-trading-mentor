// `npm run ledger:sync`                          → dry-run: local ledger totals only, no network.
// `LEDGER_SYNC=import|export npm run ledger:sync` → CLOUD_SUPABASE_URL / CLOUD_SUPABASE_SERVICE_ROLE_KEY / CLOUD_SUPABASE_PROJECT_REF
//   from the shell (never printed); the target is asserted to be that cloud project; then totals of both sides are compared.
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { ledgerTotals } from "./openai-budget";
import { assertCloudTarget, cloudTotals, exportLedger, importLedger } from "./ledger-sync";

it("ledger sync", { timeout: 300_000 }, async () => {
  const mode = process.env.LEDGER_SYNC ?? "dry-run";
  if (mode === "dry-run") return void console.log(JSON.stringify({ mode, local: ledgerTotals() }));
  const { CLOUD_SUPABASE_URL: url, CLOUD_SUPABASE_SERVICE_ROLE_KEY: key, CLOUD_SUPABASE_PROJECT_REF: ref } = process.env;
  assertCloudTarget(url, ref);
  const db = createClient(url!, key!, { auth: { persistSession: false } });
  const r = mode === "import" ? await importLedger(db) : mode === "export" ? await exportLedger(db) : null;
  if (!r) throw new Error(`LEDGER_SYNC tidak dikenal: ${mode}`);
  const cloud = await cloudTotals(db);
  console.log(JSON.stringify({ mode, ...r, cloud, equal: cloud.requests === r.local.requests && Math.abs(cloud.committed_usd - r.local.committed_usd) < 1e-9 }));
  expect(cloud.requests).toBe(r.local.requests);
});
