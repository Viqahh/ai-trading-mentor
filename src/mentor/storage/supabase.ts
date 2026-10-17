import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let admin: SupabaseClient | null = null;
/** Server-only. Browser roles have no table/RPC grants; every call passes the session-verified owner id. */
export function adminDb(): SupabaseClient {
  admin ??= createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

/** Supabase Auth client bound to this request's cookies (session, PKCE verifier); route handlers may write cookies. */
export async function authClient() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // read-only cookie store in some contexts; proxy.ts refreshes the session
        }
      },
    },
  });
}

/** Verifies the session with Supabase Auth (getUser hits the auth server; never trust the cookie alone). */
export async function sessionUserId(): Promise<string | null> {
  const { data } = await (await authClient()).auth.getUser();
  return data.user?.id ?? null;
}
