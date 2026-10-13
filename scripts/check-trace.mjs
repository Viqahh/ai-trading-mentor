// D-61: fail the build when the turns function would ship without the files the preview permit reads at runtime
// (a config key alone proved nothing: Turbopack silently skipped a literal "[id]" key). Prints file names only.
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const trace = ".next/server/app/api/mentor/conversations/[id]/turns/route.js.nft.json";
const files = new Set(JSON.parse(readFileSync(trace, "utf8")).files.map((f) => relative(process.cwd(), resolve(dirname(trace), f))));
const need = ["evals/openai-approval-cloud-preview.json", "fixtures/ta3/clear.png", "fixtures/ta3/manifest.json"];
const missing = need.filter((f) => !files.has(f));
if (missing.length) { console.error(`turns function trace is missing: ${missing.join(", ")}`); process.exit(1); }
console.log(`turns function trace includes: ${need.join(", ")}`);
