import { NextResponse } from "next/server";
import { safeNext } from "@/mentor/auth/policy";
import { authClient } from "@/mentor/storage/supabase";
import { appOrigin } from "@/mentor/core/local-live";

// TA6 M2: target of every Supabase e-mail link (verification, resend, recovery; PKCE). Expired, reused or tampered links —
// Supabase redirects with ?error=… or the code exchange fails — all end on the login page with one neutral notice.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const ok = code && !url.searchParams.get("error") && !(await (await authClient()).auth.exchangeCodeForSession(code)).error;
  // the app's configured origin, not req.url (a dev server normalizes the host and the session cookie would be on another host)
  return NextResponse.redirect(new URL(ok ? safeNext(url.searchParams.get("next")) : "/login?notice=link", appOrigin() ?? url.origin));
}
