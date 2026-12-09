import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "../contracts/errors";

// D-103 contact and deletion request. The RPCs run with the user's own session client: the database takes the account from
// auth.uid(), so a request can only ever be about the caller. Deletion itself is done by the operator (docs/IT_HANDOVER.md).
export const contactEmail = (env: Record<string, string | undefined> = process.env) => {
  const v = (env.MENTOR_CONTACT_EMAIL ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
};

export async function deletionStatus(session: SupabaseClient) {
  const { data, error } = await session.rpc("mentor_my_account_request");
  if (error) throw new Error(error.message);
  return { requested_at: (data as string | null) ?? null };
}

export async function requestDeletion(session: SupabaseClient, body: unknown) {
  const note = String((body as { note?: unknown } | null)?.note ?? "").slice(0, 500);
  const { data, error } = await session.rpc("mentor_request_account_deletion", { p_note: note });
  if (error) throw new Error(error.message);
  if (data === "FORBIDDEN") throw new MentorError("UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
  return deletionStatus(session);
}
