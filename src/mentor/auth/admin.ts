import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "../contracts/errors";
import { normalizeEmail, validEmail } from "./policy";

// D-99 beta admin. Two server-side gates: MENTOR_BETA_ADMIN_IDS (this deployment) and mentor_beta_admins (owner SQL), checked
// again inside the security-definer RPCs that also cap 7 active accounts and audit every call. No invitation or e-mail is sent;
// an added account still has to give its own consent before any AI use.
export const isAdmin = (userId: string, env: Record<string, string | undefined> = process.env) =>
  (env.MENTOR_BETA_ADMIN_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean).includes(userId);
const TEXT: Record<string, string> = { FORBIDDEN: "Bukan admin beta.", NOT_VERIFIED: "Akun belum ada atau email belum diverifikasi.", EXISTS: "Akun sudah terdaftar di beta.",
  FULL: "Batas 7 akun beta aktif sudah tercapai.", NOT_ACTIVE: "Akun tidak sedang aktif.", NOT_PAUSED: "Akun tidak sedang dijeda.", INVALID: "Permintaan tidak valid." };

export async function adminList(db: SupabaseClient, userId: string) {
  if (!isAdmin(userId)) throw new MentorError("FORBIDDEN", TEXT.FORBIDDEN);
  const { data, error } = await db.rpc("mentor_beta_admin_list", { p_admin: userId });
  if (error) throw new Error(error.message);
  if (data?.outcome !== "OK") throw new MentorError("FORBIDDEN", TEXT.FORBIDDEN);
  return data as { outcome: "OK"; cap: number; active: number; accounts: { user_id: string; email: string; status: "active" | "paused"; added_at: string; consented: boolean }[] };
}

export async function adminApply(db: SupabaseClient, userId: string, body: unknown) {
  if (!isAdmin(userId)) throw new MentorError("FORBIDDEN", TEXT.FORBIDDEN);
  const b = (body ?? {}) as { op?: unknown; email?: unknown }, email = normalizeEmail(b.email);
  if (!["ADD", "PAUSE", "RESUME"].includes(String(b.op)) || !validEmail(email)) throw new MentorError("INVALID_INPUT", TEXT.INVALID);
  const { data, error } = await db.rpc("mentor_beta_admin_apply", { p_admin: userId, p_op: b.op, p_email: email });
  if (error) throw new Error(error.message);
  if (data === "FORBIDDEN") throw new MentorError("FORBIDDEN", TEXT.FORBIDDEN);
  if (data !== "OK") throw new MentorError("INVALID_INPUT", TEXT[String(data)] ?? TEXT.INVALID);
  return adminList(db, userId);
}
