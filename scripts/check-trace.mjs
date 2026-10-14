// D-61: fail the build when a function that reads the preview permit's files at runtime would ship without them
// (a config key alone proves nothing: Turbopack silently skipped a literal "[id]" key; the page became a reader later).
// Checks the built traces, not the config. Prints file names only.
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const need = ["evals/openai-approval-cloud-preview.json", "fixtures/ta3/clear.png", "fixtures/ta3/manifest.json"];
const traces = { turns: ".next/server/app/api/mentor/conversations/[id]/turns/route.js.nft.json", page: ".next/server/app/page.js.nft.json" };
let failed = false;
for (const [name, trace] of Object.entries(traces)) {
  const files = new Set(JSON.parse(readFileSync(trace, "utf8")).files.map((f) => relative(process.cwd(), resolve(dirname(trace), f))));
  const missing = need.filter((f) => !files.has(f));
  if (missing.length) { console.error(`${name} function trace is missing: ${missing.join(", ")}`); failed = true; }
  else console.log(`${name} function trace includes: ${need.join(", ")}`);
}
if (failed) process.exit(1);
