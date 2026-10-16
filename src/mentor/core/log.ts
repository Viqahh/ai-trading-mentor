import { safeErrorDetail } from "./generate";

/**
 * TA6 M1: unexpected errors are logged without user data. Postgres "Failing row contains (...)" / "Key (...)=(...)" details
 * and e-mail addresses are dropped; keys/tokens/long blobs are redacted by safeErrorDetail; bounded length.
 */
export function logError(requestId: string, e: unknown) {
  const raw = e instanceof Error ? e.message : String(e);
  const detail = safeErrorDetail(raw.replace(/(Failing row contains|Key \().*$/s, "$1 [redacted-row]").replace(/[^\s@()"']+@[^\s@()"']+/g, "[redacted-email]"));
  console.error(JSON.stringify({ event: "mentor_error", request_id: requestId, error: e instanceof Error ? e.name : typeof e, detail }));
}
