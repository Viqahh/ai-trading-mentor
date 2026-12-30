import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { safeNext } from "@/mentor/auth/policy";
import { authClient } from "@/mentor/storage/supabase";
import { appOrigin } from "@/mentor/core/local-live";

// Only these e-mail links: signup confirmation and password recovery. Anything else is refused.
const LINK_TYPES: readonly EmailOtpType[] = ["email", "recovery"];

/**
 * TA6 M2 / D-103: target of every Supabase e-mail link. Two forms:
 * - `token_hash` + `type` (the Luna AI templates): verified on the server with verifyOtp, so the link works in any browser or
 *   device (Supabase docs: the default PKCE link "works only in the browser that signed up"). Supabase still checks the
 *   token, its expiry and single use; the session is stored in this browser's cookies.
 * - `code` (PKCE; older e-mails and the default templates): exchanged with the verifier cookie of the requesting browser.
 * Expired, reused, tampered or wrong-type links, and Supabase's ?error=…, all end on login with one neutral notice.
 * Nothing from the URL is logged.
 */
export async function GET(req: Request) {
  const url = new URL(req.url), q = url.searchParams;
  const tokenHash = q.get("token_hash"), type = q.get("type") as EmailOtpType | null, code = q.get("code");
  let ok = false;
  if (!q.get("error")) {
    const auth = (await authClient()).auth;
    if (tokenHash && type && LINK_TYPES.includes(type)) ok = !(await auth.verifyOtp({ type, token_hash: tokenHash })).error;
    else if (code && !tokenHash) ok = !(await auth.exchangeCodeForSession(code)).error;
  }
  // the app's configured origin, not req.url (a dev server normalizes the host and the session cookie would be on another host)
  return NextResponse.redirect(new URL(ok ? safeNext(q.get("next")) : "/login?notice=link", appOrigin() ?? url.origin));
}
