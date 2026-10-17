import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "../contracts/errors";

/**
 * TA6 M1 rate limits per path (docs/phases/TA6-M1.md §2), counted in Postgres (mentor_rate_hit), so they are shared by every
 * deployment that uses this database and survive a redeploy. Daily quotas, turn slots and the AI budget stay in force behind them.
 */
type Rule = { scope: "user" | "ip" | "global"; window_s: number; max: number };
export const RATE_RULES = {
  turn: [{ scope: "user", window_s: 60, max: 6 }, { scope: "user", window_s: 3600, max: 60 }, { scope: "ip", window_s: 60, max: 20 }, { scope: "global", window_s: 60, max: 60 }],
  upload: [{ scope: "user", window_s: 60, max: 5 }, { scope: "ip", window_s: 60, max: 15 }],
  read: [{ scope: "user", window_s: 60, max: 120 }], // UI polls every 2 s (30/min per open tab)
  write: [{ scope: "user", window_s: 60, max: 30 }],
  live: [{ scope: "user", window_s: 60, max: 10 }],
  // TA6 M2 signup / resend / recover (no session): "user" = sha of the e-mail address; Supabase Auth limits apply behind it.
  auth: [{ scope: "user", window_s: 3600, max: 3 }, { scope: "ip", window_s: 600, max: 10 }, { scope: "global", window_s: 60, max: 60 }],
} satisfies Record<string, Rule[]>;
export type RateClass = keyof typeof RATE_RULES;
/** Expensive paths fail closed when the limiter store is unavailable; reads fail open (logged) so the UI keeps working. */
const FAIL_CLOSED: RateClass[] = ["turn", "upload", "write", "live", "auth"];

/**
 * The client IP only where the platform sets it: on Vercel `x-real-ip` is written by the edge (a client value is overwritten);
 * anywhere else no header is trusted and the IP rules are skipped (local dev sits behind no proxy).
 */
export function trustedIp(headers: Headers, env: Record<string, string | undefined> = process.env): string | null {
  return env.VERCEL === "1" ? headers.get("x-real-ip") : null;
}

/**
 * Limit multiplier for local test servers only (review F3): the same fence as the test provider (MENTOR_TEST_PROVIDER=1 and
 * not production); finite and > 0, otherwise 1. A production build always gets 1 whatever its env says.
 */
export function rateScale(env: Record<string, string | undefined> = process.env): number {
  const s = Number(env.MENTOR_RATE_SCALE);
  return env.NODE_ENV !== "production" && env.MENTOR_TEST_PROVIDER === "1" && Number.isFinite(s) && s > 0 ? s : 1;
}

export function rateKeys(cls: RateClass, userId: string, ip: string | null, scale = 1) {
  const id = { user: userId, ip: ip && createHash("sha256").update(ip).digest("hex").slice(0, 32), global: "all" };
  // auth limits are per address and never scaled: test servers use a fresh address per test and can still see the 429
  return RATE_RULES[cls].filter((r) => id[r.scope]).map((r) => ({ key: `${r.scope}:${cls}:${r.window_s}:${id[r.scope]}`, window_s: r.window_s, max: cls === "auth" ? r.max : Math.ceil(r.max * scale) }));
}

export async function rateCheck(db: SupabaseClient, cls: RateClass, userId: string, ip: string | null,
  o: { scale?: number; onStoreError?: (e: unknown) => void } = {}) {
  const { data, error } = await db.rpc("mentor_rate_hit", { p_rules: rateKeys(cls, userId, ip, o.scale) });
  if (error) {
    o.onStoreError?.(error);
    if (FAIL_CLOSED.includes(cls)) throw new MentorError("RATE_LIMITED", "Pembatas permintaan sedang tidak tersedia. Coba lagi sebentar lagi.", true, 5);
    return;
  }
  if (data?.outcome === "RATE_LIMITED")
    throw new MentorError("RATE_LIMITED", "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.", true, Number(data.retry_after) || 1);
}
