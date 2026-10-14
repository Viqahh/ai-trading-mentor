import type { NextConfig } from "next";

// Read at runtime by the hosted preview permit (D-61; keys are strict globs under Turbopack, so "*" not a literal "[id]").
// turns: approval + the REVIEWED clear fixture and manifest (canonical upload hash, same sharp build as the upload path).
// "/": the page asks the permit which flows to offer (access()), which reads the approval.
// scripts/check-trace.mjs fails the build when a trace lacks any of these.
const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/mentor/conversations/*/turns": ["./evals/openai-approval-cloud-preview.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
    "/": ["./evals/openai-approval-cloud-preview.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
  },
};

export default nextConfig;
