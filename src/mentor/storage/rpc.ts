import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "../contracts/errors";

// TA6 M1: the turn-slot trigger (migration 20261016000001) refuses inside the claim transaction; everything rolls back.
const SLOT: Record<string, string> = {
  MENTOR_SLOT_USER: "Masih ada jawaban lain yang sedang diproses. Tunggu salah satu selesai, lalu kirim lagi.",
  MENTOR_SLOT_GLOBAL: "Mentor sedang sibuk. Coba lagi sebentar lagi.",
};

export async function rpc<T = Record<string, unknown>>(db: SupabaseClient, fn: string, args: object): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error && SLOT[error.message]) throw new MentorError("RATE_LIMITED", SLOT[error.message], true, 5);
  if (error) throw Object.assign(new Error(`${fn}: ${error.message}`), { sqlstate: error.code }); // logs keep only the SQLSTATE
  return data as T;
}
