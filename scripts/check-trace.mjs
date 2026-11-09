// D-61: fail the build when a function that reads the preview permit's files at runtime would ship without them
// (a config key alone proves nothing: Turbopack silently skipped a literal "[id]" key; the page became a reader later).
// Checks the built traces, not the config. Prints file names only.
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// D-67: the owner-trial approval exists only after the owner's decision; from then on every permit route must carry it.
const need = ["fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json", "evals/openai-approval-production.json", "evals/openai-approval-beta.json", "evals/openai-approval-cloud-preview.json", "fixtures/ta3/clear.png", "fixtures/ta3/manifest.json",
  ...(existsSync("evals/openai-approval-owner-trial.json") ? ["evals/openai-approval-owner-trial.json"] : [])];
const traces = {
  turns: [".next/server/app/api/mentor/conversations/[id]/turns/route.js.nft.json", need],
  page: [".next/server/app/page.js.nft.json", need],
  hub: [".next/server/app/learn/page.js.nft.json", need],
  live: [".next/server/app/api/mentor/live/route.js.nft.json", need],
  "test-image": [".next/server/app/api/mentor/live/test-image/route.js.nft.json", ["fixtures/ta3/clear.png"]],
  conversation: [".next/server/app/api/mentor/conversations/[id]/route.js.nft.json", ["fixtures/ta3/clear.png", "fixtures/ta3/manifest.json"]],
};
let failed = false;
for (const [name, [trace, want]] of Object.entries(traces)) {
  const files = new Set(JSON.parse(readFileSync(trace, "utf8")).files.map((f) => relative(process.cwd(), resolve(dirname(trace), f))));
  const missing = want.filter((f) => !files.has(f));
  if (missing.length) { console.error(`${name} function trace is missing: ${missing.join(", ")}`); failed = true; }
  else console.log(`${name} function trace includes: ${want.join(", ")}`);
}
if (failed) process.exit(1);
