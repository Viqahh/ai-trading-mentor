import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "../contracts/errors";
import { appOrigin } from "../core/local-live";
import { rateCheck, trustedIp } from "../core/rate-limit";
import { authClient } from "../storage/supabase";
import { GENERIC_SENT, mayRegister, normalizeEmail, passwordProblem, signupAllowlist, signupOpen, validEmail } from "./policy";

// TA6 M2 accounts on Supabase Auth's own mechanisms (docs/phases/TA6-M2.md):
// - public signup stays disabled in Supabase; the server creates allowlisted accounts WITHOUT a password (admin API), and the
//   owner of the address sets one only after following the verification link (no pre-registration takeover);
// - verification, resend and password reset are Supabase e-mails with the PKCE flow → /auth/callback exchanges the code;
// - every e-mail endpoint answers the same way whether the account exists or is allowed (no enumeration) and is rate limited
//   per address hash, per trusted IP and globally (M1 limiter), on top of Supabase's own limits.

const SET_PASSWORD_WINDOW_S = 15 * 60;

function callbackUrl(next: string) {
  const origin = appOrigin();
  if (!origin) throw new MentorError("FEATURE_UNAVAILABLE", "Fitur akun belum dikonfigurasi di server ini.");
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

async function emailFrom(db: SupabaseClient, req: Request, body: unknown) {
  const email = normalizeEmail((body as { email?: unknown } | null)?.email);
  if (!validEmail(email)) throw new MentorError("INVALID_INPUT", "Masukkan alamat email yang valid.");
  await rateCheck(db, "auth", createHash("sha256").update(email).digest("hex").slice(0, 32), trustedIp(req.headers));
  return email;
}

/** Signup verification (also "resend"): Supabase sends it only for an existing, unconfirmed account; anything else is a no-op. */
async function sendVerification(email: string) {
  const { error } = await (await authClient()).auth.resend({ type: "signup", email, options: { emailRedirectTo: callbackUrl("/auth/password?new=1") } });
  mailProblem(error);
}

/**
 * D-103: project-wide mail limits are told, not hidden behind "sent". Both codes are about the project's mail setup (no
 * custom SMTP: only team addresses; hourly cap), not about whether an account exists, so saying so leaks nothing.
 * Any other error keeps the generic answer (it may depend on the account) and is logged without the address.
 */
export function mailProblem(error: { code?: string; status?: number; message?: string } | null) {
  if (!error) return;
  console.error(JSON.stringify({ event: "auth_mail_error", code: error.code ?? null, status: error.status ?? null }));
  if (error.code === "email_address_not_authorized")
    throw new MentorError("FEATURE_UNAVAILABLE", "Email verifikasi belum dapat dikirim ke alamat di luar tim pengelola: server email Luna AI belum dikonfigurasi. Hubungi pengelola.");
  if (error.code === "over_email_send_rate_limit" || error.status === 429)
    throw new MentorError("FEATURE_UNAVAILABLE", "Batas pengiriman email sedang tercapai. Coba lagi sekitar satu jam lagi.");
}

export async function signup(db: SupabaseClient, req: Request, body: unknown) {
  if (!signupOpen() && !signupAllowlist().length) throw new MentorError("FEATURE_UNAVAILABLE", "Pendaftaran belum dibuka.");
  const email = await emailFrom(db, req, body);
  if (mayRegister(email)) {
    // An existing address fails here (email_exists) and only gets a verification if it is still unconfirmed.
    await db.auth.admin.createUser({ email, email_confirm: false });
    await sendVerification(email);
  }
  return { ok: true, message: GENERIC_SENT };
}

export async function resendVerification(db: SupabaseClient, req: Request, body: unknown) {
  const email = await emailFrom(db, req, body);
  if (mayRegister(email)) await sendVerification(email);
  return { ok: true, message: GENERIC_SENT };
}

export async function recover(db: SupabaseClient, req: Request, body: unknown) {
  const email = await emailFrom(db, req, body);
  mailProblem((await (await authClient()).auth.resetPasswordForEmail(email, { redirectTo: callbackUrl("/auth/password") })).error); // unknown address: no e-mail, same answer
  return { ok: true, message: GENERIC_SENT };
}

/**
 * App endpoint: a new password only within 15 minutes of an e-mail link session (JWT amr "otp"/"recovery"/"email/signup").
 * Boundary (review C1, probed on local Auth v2.197.0): this guards THIS endpoint only. Supabase Auth itself accepts
 * updateUser({password}) from any valid session (secure_password_change = false), including an ordinary password session
 * and a recovery session older than 15 minutes, using the public project URL/key. Provider-wide enforcement would be a
 * separate Auth setting decision (secure_password_change = reauthentication within 24 h, not this 15-minute rule).
 * Supabase's updateUser revokes every other session of the account itself and keeps this one (review C2, verified locally:
 * other session /user 403 session_not_found, refresh 400), so no extra sign-out call is made.
 */
export async function setPassword(body: unknown) {
  const password = (body as { password?: unknown } | null)?.password;
  if (typeof password !== "string") throw new MentorError("INVALID_INPUT", "Password wajib diisi.");
  const problem = passwordProblem(password);
  if (problem) throw new MentorError("INVALID_INPUT", problem);
  const sb = await authClient();
  const { data: claims } = await sb.auth.getClaims(); // verifies the JWT
  const amr = (claims?.claims.amr ?? []) as { method: string; timestamp: number }[];
  const now = Date.now() / 1000;
  if (!amr.some((m) => ["otp", "recovery", "email/signup"].includes(m.method) && now - m.timestamp <= SET_PASSWORD_WINDOW_S))
    throw new MentorError("FORBIDDEN", "Tautan sudah kedaluwarsa. Minta tautan baru dari halaman lupa password.");
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new MentorError("INVALID_INPUT", error.code === "same_password" ? "Password baru harus berbeda dari yang lama." : "Password tidak memenuhi kebijakan.");
  return { ok: true };
}
