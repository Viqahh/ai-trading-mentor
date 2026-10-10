import type { SupabaseClient } from "@supabase/supabase-js";

export async function rpc<T = Record<string, unknown>>(db: SupabaseClient, fn: string, args: object): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}
