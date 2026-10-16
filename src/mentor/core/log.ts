/**
 * TA6 M1 (review F2): unexpected errors are logged as an allowlist of safe metadata only — never a message, detail, body or
 * prompt (a Postgres message can quote any stored value). Correlate with request_id; the client gets a generic error.
 */
const CLASSES = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AbortError", "TimeoutError", "MentorError", "ProviderError"]);
const SQLSTATE = /^[0-9A-Z]{5}$/;

export function logError(requestId: string, e: unknown, op: "route" | "turn" | "rate_limit") {
  const name = e instanceof Error && CLASSES.has(e.name) ? e.name : "Other";
  const code = (e as { sqlstate?: unknown; code?: unknown } | null)?.sqlstate ?? (e as { code?: unknown } | null)?.code;
  console.error(JSON.stringify({ event: "mentor_error", request_id: requestId, op, error_class: name,
    sqlstate: typeof code === "string" && SQLSTATE.test(code) ? code : null }));
}
