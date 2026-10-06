# Agent instructions — AI Trading Mentor
Read README.md, docs/PRD.md, docs/STATUS.md and current phase spec before edits. Then read only contracts relevant to that phase. Follow existing repository instructions and direct user request.

## Scope
- Implement only the phase explicitly requested. START-HERE means TA0 audit/spec, no application build.
- Tutor teaching, not trading signal/execution engine.
- Reuse host code where available; no full platform rewrite.
- Custom Rules never override product invariants.
- Immutable chart source/snapshot/preferences revisions on each turn.
- Validate server-side ownership, schema, evidence refs and source labels.
- Do not fabricate missing prices, candles, indicators, test results or approvals.
- UI must not claim fixture data is live or unimplemented feature works.

## Work efficiently
Use rg and focused reads. Avoid rereading entire repo/doc pack per small task. Keep small modules, one provider adapter, one context adapter. No future providers, vector DB, microservices or fine-tuning unless current phase requires them.
Do not launch sub-agents unless user or applicable repository instructions explicitly requests it.
Tests must verify behavior/risk: state transitions, source binding/races, ownership, retry, invalid outputs. Run relevant checks and required repo checks; no repetitive full-suite runs after green without changes.
Before changing scope/contracts, record the reason in DECISIONS.md and align affected docs. Clarify only material unresolved dependencies; progress on independent authorized work.

## Completion
Update STATUS.md and current spec checklist to actual results. Summarize changes/checks/limits. Use repository branch/commit/push workflow only within current authorization. No automatic merge/deploy, secrets in commits, destructive migrations or writes into unrelated project databases.
Production safety is implemented as normal code, not vague disclaimers.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
