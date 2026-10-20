import { z } from "zod";

/** Trusted deployment config only; never a request Host, body user id, or Preview flag. */
export function productionTarget(env: Record<string, string | undefined>) {
  const owner = z.uuid().safeParse(env.MENTOR_PRODUCTION_OWNER_ID);
  const ref = env.MENTOR_PRODUCTION_SUPABASE_REF;
  const origin = env.MENTOR_APP_ORIGIN;
  const own = [env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map(h => `https://${h}`);
  if (env.NODE_ENV !== "production" || env.VERCEL_ENV !== "production" || !env.VERCEL_PROJECT_ID
    || env.VERCEL_PROJECT_ID !== env.MENTOR_PRODUCTION_PROJECT_ID || !owner.success
    // Known Preview resources must never become the Production target by copying env values.
    || env.VERCEL_PROJECT_ID === "prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4" || ref === "nsjyakdlrlmhcoliqddo"
    || !ref || !/^[a-z]{20}$/.test(ref) || env.NEXT_PUBLIC_SUPABASE_URL !== `https://${ref}.supabase.co`
    || !origin || !own.includes(origin)) return null;
  return { ownerId: owner.data, origin };
}
