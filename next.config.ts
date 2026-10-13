import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Read at runtime by the hosted preview permit (D-61): its approval, and the REVIEWED clear fixture + manifest from which the
  // canonical (re-encoded) upload hash is computed with the same sharp build as the upload path.
  outputFileTracingIncludes: {
    "/api/mentor/conversations/[id]/turns": ["./evals/openai-approval-cloud-preview.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
  },
};

export default nextConfig;
