// `npm run eval:ta3:diag` → TA3 HTTP 400 diagnosis, dry-run only: prints the A/B control plan (hashes and parameters,
// no prompt text, key or image data); report in evals/runs/ (local). No provider, no network. EVAL_MODE=live is refused.
import { expect, it } from "vitest";
import { runDiagEntry, writeDiagReport } from "./ta3-diag";

it("TA3 HTTP 400 diagnosis (dry-run)", async () => {
  const r = await runDiagEntry(process.env);
  console.log(JSON.stringify({ status: r.status, requests_sent: r.requests_sent, live_controls: r.live_controls, requests: r.requests,
    interpretation: r.interpretation, report: writeDiagReport(r) }, null, 2));
  expect(r.requests_sent).toBe(0);
});
