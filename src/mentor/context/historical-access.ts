import { z } from "zod";
import { MentorError } from "../contracts/errors";
import { productionTarget } from "../core/production-target";

/** Display permission only. It never grants a model call or changes the fixture's original review scope. */
export function historicalAccess(userId?: string | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!env.VERCEL_ENV && env.NODE_ENV !== "production") return true;
  if (env.VERCEL_ENV === "production") return env.MENTOR_HISTORICAL_PRODUCTION_ENABLED === "true"
    && !!userId && !!productionTarget(env)?.memberIds.includes(userId.toLowerCase());
  if (env.VERCEL_ENV !== "preview" || env.MENTOR_HISTORICAL_PREVIEW_ENABLED !== "true"
    || !env.VERCEL_PROJECT_ID || env.VERCEL_PROJECT_ID !== env.MENTOR_PREVIEW_PROJECT_ID) return false;
  const users = z.array(z.uuid()).min(1).safeParse(env.MENTOR_HISTORICAL_PREVIEW_USERS?.split(",").map((id) => id.trim().toLowerCase()));
  return users.success && !!userId && users.data.includes(userId.toLowerCase());
}

export function requireHistoricalAccess(userId?: string | null) {
  if (!historicalAccess(userId)) throw new MentorError("FEATURE_UNAVAILABLE", "Chart historis hanya tersedia di development lokal, Preview privat atau Production yang diizinkan.");
}
