import type { NextConfig } from "next";

// Read at runtime by the hosted preview permit (D-61; keys are strict globs under Turbopack, so "*" not a literal "[id]").
// turns: approval + the REVIEWED clear fixture and manifest (canonical upload hash, same sharp build as the upload path).
// "/" and /api/mentor/live: the page and the UI's refresh ask the permit which flows to offer (access() reads the approval);
// test-image serves the clear fixture.
// scripts/check-trace.mjs fails the build when a trace lacks any of these.
const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/mentor/conversations/*/turns": ["./fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json", "./evals/openai-approval-production.json", "./evals/openai-approval-beta.json", "./evals/openai-approval-cloud-preview.json", "./evals/openai-approval-owner-trial.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
    "/": ["./fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json", "./evals/openai-approval-production.json", "./evals/openai-approval-beta.json", "./evals/openai-approval-cloud-preview.json", "./evals/openai-approval-owner-trial.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
    "/api/mentor/live": ["./fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json", "./evals/openai-approval-production.json", "./evals/openai-approval-beta.json", "./evals/openai-approval-cloud-preview.json", "./evals/openai-approval-owner-trial.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
    "/learn": ["./fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json", "./evals/openai-approval-production.json", "./evals/openai-approval-beta.json", "./evals/openai-approval-cloud-preview.json", "./evals/openai-approval-owner-trial.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
    "/api/mentor/live/test-image": ["./fixtures/ta3/clear.png"],
    // D-66: GET conversation computes price_confirmable from the reviewed clear hash
    "/api/mentor/conversations/*": ["./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"],
  },
  // D-86: the only frame the app embeds is the official TradingView widget (its iframe origin, observed with the real widget).
  // frame-src only: no wildcard, and no script-src, which would need per-request nonces for Next's inline scripts.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-src https://www.tradingview-widget.com" }] }];
  },
};

export default nextConfig;
