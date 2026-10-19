# TA6 M2 — independent closure review

Date: 19 October 2026
Repository: https://github.com/Viqahh/ai-trading-mentor
Reviewed source: fcaacc54d50fda7a147b673482092d99b7e16b6c
Previous source: b12db9f521a157b76c8b86bef98b382da9e257b9

Verdict: F1/F2 CLOSED offline. C1 security boundary clarified; C2 redundant sign-out removed with provider-session regression coverage. Ready to proceed to a protected Preview M2 release and cloud verification, with AI and public signup still off. This is not Production approval or approval to enable paid AI.

## Independent checks

Retrieved the exact committed policy, service, forms, login, callback, unit tests, DB session tests, browser auth tests and M2 phase/release plan from GitHub. Executed the original source in an isolated Vitest harness: 24/24 passed (7 repository auth unit cases and 17 independent cases). No application fix was applied by this reviewer.

Seven targeted regression cases were also executed against the old b12db9f modules using the same closure expectations: all seven failed as expected. These cover five unsafe redirect inputs and the rejected-fetch path in both forms. The final-source run was green; the old-source run intentionally proves the regressions catch the defects.

### F1 — CLOSED offline

safeNext rejects control characters, parses against a fixed origin, and checks both the initial parsed origin and the returned canonical path when parsed again. Independent callback execution with a simulated successful code exchange remained on the app origin for tab, tab-plus-backslash, dot-segment, parent-segment and encoded-dot variants. Ordinary local paths and the existing denied cases remain covered. Read the browser regressions exercising login and a genuine Mailpit recovery link with successful code exchange; did not rerun those browser tests here.

### F2 — CLOSED offline for rejected requests

Both actual form submit callbacks were invoked with a rejected fetch and simulated React state hooks. Each resolved without throwing, set busy back to false and displayed feedback. Password feedback explains that completion is uncertain; neither form automatically resubmits. A second, explicitly invoked submission succeeded once transport recovered. The existing form fields are retained in the component markup. The browser regressions also assert retained email input and recovery controls.

Scope of this result: rejected/aborted requests. The patch does not introduce an application-owned fetch deadline; this review does not assert a maximum recovery time for a connection that remains pending indefinitely.

### C1 — boundary clarified

The source and current M2 design now explicitly say that the 15-minute email-AMR condition protects the app endpoint only. Direct Supabase updateUser from a valid session is not blocked by that app condition. The committed DB test covers an ordinary password session; the 1201-second recovery probe is implementer-reported, not independently rerun here. secure_password_change remains a separately scoped provider setting, not an implicit guarantee of this release.

### C2 — addressed offline; cloud check pending

Removed the redundant signOut(others). Independent service execution confirms a successful update now makes only the updateUser call. Read tests/db/m2-sessions.test.ts: it asserts another session's /user rejection and refresh rejection, current-session survival and refusal of the old password after updateUser alone. Browser reset coverage checks app API access before and after reset. These provider tests were reported passing on local Auth v2.197.0; this reviewer did not run local Auth or cloud.

## Limits and verification provenance

- Independently executed: the isolated 24-case source harness and seven old-source regression failures.
- Read but not independently executed: DB/provider probes and Playwright/Mailpit E2E.
- Implementer-reported final checks: lint, typecheck, unit 473, DB 99, E2E 55 and build/secret audit. Those are not reviewer rerun counts.
- No cloud, deployment, migration, real email, AI call or ledger mutation was performed during this review.
- This is a focused closure review of the previous findings, not a complete application security audit.

## Next release gate

1. Confirm Supabase Preview nsjyakdlrlmhcoliqddo and Vercel ai-trading-mentor-preview; retain AI/live off, public signup off and empty/unset signup allowlist. Reconcile the 624 HTTP / USD1.4985133 historical checkpoint before proceeding.
2. Review and record the exact current Auth settings before applying only the reviewed M2 changes: confirmations enabled, minimum password length 8, letters_digits and the reviewed callback redirect allowlist. No migration is required. Preserve unrelated Auth configuration; secure_password_change is a separate decision.
3. Deploy fcaacc54d50fda7a147b673482092d99b7e16b6c to protected Preview, without Production or alias. Keep M1 protections, build/trace and secret checks.
4. With the owner's session and email authorization, verify login, forgot-password delivery, successful callback, reset, old-password refusal, current-session survival and other-device API/refresh rejection on hosted Auth. Verify closed signup, unsafe-next handling and form recovery. Record actual hosted Auth version if available; rely on observed session behavior as the gate.
5. Record unchanged AI ledger/scopes and a rollback restoring the previously recorded Auth settings plus the prior deployment. Do not weaken unrelated security settings as a generic rollback.

Default Supabase email delivery remains restricted; stop and report a delivery restriction rather than silently adding SMTP credentials or widening recipients. Changes to external recipients or AI activation require their separately defined scope. M3 remains deferred until the owner supplies the design. D-68 remains ACCEPT WITH LIMITATIONS; no rerun requested.
