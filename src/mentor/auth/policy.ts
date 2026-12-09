// TA6 M2 account rules shared by pages (client) and auth routes (server). No secrets, no I/O.

/** Same as Supabase Auth (supabase/config.toml: minimum_password_length = 8, password_requirements = "letters_digits"); 72 = bcrypt input limit. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Password minimal 8 karakter.";
  if (new TextEncoder().encode(pw).length > 72) return "Password maksimal 72 byte.";
  if (!/\p{L}/u.test(pw) || !/\p{N}/u.test(pw)) return "Password harus berisi huruf dan angka.";
  return null;
}

/**
 * A same-origin path, decided on the PARSED URL (review F1: "/<tab>/evil.example" passed a prefix check and the URL parser
 * dropped the tab → "//evil.example"). Control characters are refused outright; the input must start with "/" and resolve
 * against a fixed base to that same origin, and so must the canonical path + query + hash it returns. Anything else → "/".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || /[\u0000-\u001f\u007f]/.test(next)) return "/";
  const base = "http://app.invalid";
  try {
    const u = new URL(next, base);
    const out = u.pathname + u.search + u.hash;
    // the canonical form must itself stay on the origin: "/.//evil" normalizes to "//evil"
    return u.origin === base && new URL(out, base).origin === base ? out : "/";
  } catch {
    return "/";
  }
}

export const normalizeEmail = (e: unknown) => (typeof e === "string" ? e.trim().toLowerCase() : "");
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/**
 * Controlled signup (server only reads it): MENTOR_SIGNUP_ALLOWLIST = comma list of e-mails and/or "@domain". Empty/unset =
 * signup closed. Supabase public signup stays disabled; accounts are created by the server with the admin API.
 */
export function signupAllowlist(env: Record<string, string | undefined> = process.env): string[] {
  return (env.MENTOR_SIGNUP_ALLOWLIST ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}
export const signupAllowed = (email: string, list: string[]) => list.some((x) => (x.startsWith("@") ? email.endsWith(x) : email === x));
/**
 * D-103 open beta signup: MENTOR_SIGNUP_OPEN=on accepts any valid address (verification e-mail first, password after it).
 * An account alone grants nothing: AI needs a beta slot (max 7, DB-side) and consent; market data stays internal-only.
 */
export const signupOpen = (env: Record<string, string | undefined> = process.env) => env.MENTOR_SIGNUP_OPEN === "on";
export const mayRegister = (email: string, env: Record<string, string | undefined> = process.env) => signupOpen(env) || signupAllowed(email, signupAllowlist(env));

/** The same answer whether or not the account exists or is allowed (no account enumeration). */
export const GENERIC_SENT = "Jika email ini dapat dipakai, kami sudah mengirim tautan. Periksa kotak masuk (dan folder spam) lalu ikuti tautannya.";
