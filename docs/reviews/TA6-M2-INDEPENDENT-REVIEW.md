# TA6 M2 — independent review
Date: 17 October 2026
Source reviewed: b12db9f521a157b76c8b86bef98b382da9e257b9
Repository: https://github.com/Viqahh/ai-trading-mentor
Verdict: HOLD Preview M2 release. Correct F1 and F2 offline, and clarify C1/C2 before re-review.

## Scope and evidence

Read the commit diff, auth service/policy, all new auth routes and forms, shared handler, session client, rate limiter, local configuration, E2E tests, and M2 release plan. Executed original source modules in an isolated Vitest harness; source retrieved at the exact SHA above, with no fix applied.

Results: 21/21 test cases passed: 7 existing M2 unit cases + 14 independent cases. Some independent cases intentionally assert the vulnerable behavior to prove its presence. This is NOT a claim that the security gate passed.

Supabase/storage, network and React hook boundaries were simulated. Callback tests execute the original GET handler and NextResponse with a successful code exchange simulated. UI failure tests invoke the original form submit callbacks with simulated hooks and rejected fetch. Existing M2 unit tests use their original Supabase mocks; a setup mock isolates appOrigin from unrelated provider dependencies. No AI or real email was called.

Did not rerun full lint/typecheck/build/DB/browser E2E or access cloud. Local Supabase port was unavailable here. Counts 473/97/51 and cloud readiness remain the implementer's report, not independent results. No repository branch, cloud, migration or deployment was changed.

## F1 — P1: safeNext allows an external redirect after URL normalization

Locations: src/mentor/auth/policy.ts:12; src/app/auth/callback/route.ts:13; src/mentor/ui/LoginForm.tsx.

safeNext checks the raw first two characters and rejects CR/LF, but permits a tab after the initial slash. The URL parser removes tab characters. An input that passed validation then becomes a network-path reference to another host.

Reproducer (JavaScript escaped strings; \t means one actual tab):

```js
const next = "/\t/evil.example/path";
safeNext(next) === next; // true on b12db9f
new URL(safeNext(next), "https://mentor.example.test").href;
// "https://evil.example/path"
```

Both "/\t/evil.example/path" and "/\t\\evil.example/path" reproduced. With an authorized email callback simulated, the actual GET handler emits Location: https://evil.example/path. Login consumes the same helper. The initial query parameter can encode the tab as %09.

Impact: authentication links/login can redirect a user to an attacker-controlled page. This finding does NOT demonstrate JWT leakage or account takeover.

Small fix: validate the parsed URL's origin against a fixed trusted base, reject control characters, and return a canonical same-origin path. Preserve valid paths and queries. Do not implement another scattered filter per caller.

Acceptance:
- Encoded tab and tab-plus-backslash inputs stay on the app in login and a SUCCESSFUL callback.
- Existing //, /\\, external schemes and CR/LF remain rejected.
- Valid local query/hash paths work.
- Browser coverage must include a successful callback: the current external callback E2E has no code, so it only exercises the failure redirect.

## F2 — P2: network rejection leaves both new forms permanently busy

Locations: src/mentor/ui/AuthForms.tsx:6–8, 15–20 and 44–54.

EmailForm and PasswordForm set busy=true, await post(), and clear busy only after resolution. post() does not catch fetch rejection. A connection interruption causes an unhandled rejection, no new error feedback, and a disabled button until reload. This affects signup, resend, forgot password and password submission.

Independent reproduction for each form:
- fetch rejects with TypeError("Failed to fetch");
- submit promise rejects;
- busy updates contain only [true], with no false;
- error/message setter was never called.

Small fix: catch network failure at the existing shared request boundary or submit handler, provide safe actionable feedback, and always clear busy in finally. Preserve entered values. Do not automatically resubmit a password mutation when its outcome is unknown.

Acceptance:
- Offline/timeout/connection loss produces feedback and re-enables the form.
- Retry works when transport recovers.
- For a lost password-update response, explain that completion may be uncertain and allow login/recovery with the new password, without falsely claiming rollback.
- Add one browser test with an aborted request plus focused tests for both forms.

## C1 — security wording exceeds the application's actual boundary

service.ts:60–62 says an ordinary stolen session cannot change the password. The 15-minute AMR rule only protects /api/auth/password. Supabase Auth is independently reachable using its public project URL/key and the user's valid session. Local config explicitly has secure_password_change=false.

Official documentation permits authenticated updateUser({password}) and says disabled reauthentication allows password changes at any time. Therefore the application's guard is not a provider-wide security guarantee.

Before release:
- Probe direct Supabase updateUser locally with an ordinary password session, and with a recovery session older than the app's 15-minute window.
- Record what the provider actually accepts and narrow code/docs claims accordingly.
- If stricter provider-side enforcement is required, propose the smallest supported setting separately; do not build custom auth or silently change cloud configuration.
- Merely enabling secure_password_change does not itself impose an email-only 15-minute rule: the documented recent-session window is 24 hours.

Sources:
- https://supabase.com/docs/reference/javascript/auth-updateuser
- https://supabase.com/docs/guides/auth/password-security

This is a source/configuration/documentation finding, not a live exploit test against the user's Supabase instance.

## C2 — explicit signOut(others) error: observed, but not established as a security failure

An injected returned error from signOut(others) is ignored by setPassword, which still returns {ok:true}. This behavior reproduced, but the mock does not establish that sessions remain active.

Upstream Supabase UserUpdate calls User.UpdatePassword inside its transaction. The model method logs out all sessions except the current session. Thus the extra signOut call may be redundant, and treating its error as proof of failed session revocation would be incorrect.

Prefer proving the behavior on the project's actual local Auth version: force the extra signOut failure while performing a real password change, then test another session's getUser, refresh and app API. If native updateUser already guarantees revocation, remove the redundant call and update tests/docs instead of inventing a compensating system. Otherwise handle the actual partial-success condition explicitly. Keep session-revocation coverage.

Sources:
- https://github.com/supabase/auth/blob/master/internal/api/user.go
- https://github.com/supabase/auth/blob/master/internal/models/user.go

These are upstream sources read during review, not confirmation of the exact hosted Auth version.

## Re-review gate

Fix F1/F2; clarify C1 and resolve C2 against actual local behavior. Run focused regressions, lint/typecheck/unit/build and baseline E2E; run DB tests when relevant to changes. Keep signup public off, AI off, no cloud/deploy/real email. Preserve historical ledger and D-68 closure. Commit/push one correction batch and report final SHA.

M1 remains closed for its already reviewed private Preview scope. This review does not reopen D-68 or request an AI rerun. Do not start M3 until the owner supplies the design.
