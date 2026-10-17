import { ERRORS, MentorError } from "@/mentor/contracts/errors";
import { adminDb, sessionUserId } from "@/mentor/storage/supabase";
import { appOrigin } from "@/mentor/core/local-live";
import { IMAGE_TYPES, mb, readCapped, uploadCap } from "@/mentor/context/image";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rateCheck, rateScale, trustedIp, type RateClass } from "@/mentor/core/rate-limit";
import { logError } from "@/mentor/core/log";

type Ctx = { req: Request; body: unknown; db: SupabaseClient; userId: string; requestId: string; params: Record<string, string> };

/**
 * Every route: same-origin check for mutations, session verified per request, typed error body.
 * accept "image" (upload route only, TA3 §3.2): raw image body, Origin must equal appOrigin() (MENTOR_APP_ORIGIN, or this Vercel deployment's URL),
 * exact image Content-Type, byte-capped stream. A handler may return a Response (binary content).
 * rate (TA6 M1): per-path limits after the session check, before any service work; default read (GET) or write.
 * MENTOR_RATE_SCALE multiplies every limit on local test servers only (rateScale; production is always 1).
 * public (TA6 M2 signup/resend/recover only): no session; userId is ""; the handler applies its own "auth" limit per e-mail.
 */
export function route(fn: (ctx: Ctx) => Promise<unknown>, opts: { accept?: "image"; rate?: RateClass; public?: true } = {}) {
  return async (req: Request, { params }: { params: Promise<Record<string, string>> }) => {
    const requestId = crypto.randomUUID();
    const fail = (e: MentorError) =>
      Response.json({ code: e.code, message: e.message, retryable: e.retryable, request_id: requestId },
        { status: ERRORS[e.code].status, headers: e.retryAfter ? { "retry-after": String(e.retryAfter) } : undefined });
    try {
      if (req.method !== "GET") {
        // Compare against the Host the browser sent (req.url may be normalized to another host name in dev).
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== req.headers.get("host")) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
      }
      // Read the (small, JSON-only) body before any other await: if the client cancels while we verify the
      // session, the request body may no longer be readable and an already-sent turn would be lost.
      let body: unknown = undefined;
      if (opts.accept === "image") {
        const expected = appOrigin();
        if (!expected || req.headers.get("origin") !== expected) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
        if (process.env.MENTOR_IMAGE_ENABLED !== "true") throw new MentorError("FEATURE_UNAVAILABLE", "Upload gambar belum tersedia.");
        const type = req.headers.get("content-type") ?? "";
        if (!(IMAGE_TYPES as readonly string[]).includes(type)) throw new MentorError("UNSUPPORTED_MEDIA", "Hanya JPEG, PNG atau WebP yang didukung.");
        const cap = uploadCap();
        if (Number(req.headers.get("content-length")) > cap) throw new MentorError("FILE_TOO_LARGE", `Gambar melebihi ${mb(cap)}.`);
        body = { mime: type, data: await readCapped(req.body, cap) };
      } else if (req.method === "POST" || req.method === "PUT") {
        // JSON only: a cross-site form cannot send application/json without a CORS preflight.
        if (!req.headers.get("content-type")?.startsWith("application/json"))
          throw new MentorError("MALFORMED", "Content-Type harus application/json.");
        try {
          body = await req.json();
        } catch {
          throw new MentorError("MALFORMED", "Body harus JSON.");
        }
      }
      const db = adminDb();
      if (opts.public) {
        const out = await fn({ req, body, db, userId: "", requestId, params: await params });
        return out instanceof Response ? out : Response.json(out);
      }
      const userId = await sessionUserId();
      if (!userId) throw new MentorError("UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
      await rateCheck(db, opts.rate ?? (req.method === "GET" ? "read" : "write"), userId, trustedIp(req.headers),
        { scale: rateScale(), onStoreError: (e) => logError(requestId, e, "rate_limit") });
      const out = await fn({ req, body, db, userId, requestId, params: await params });
      return out instanceof Response ? out : Response.json(out);
    } catch (e) {
      if (e instanceof MentorError) return fail(e);
      logError(requestId, e, "route");
      return fail(new MentorError("INTERNAL", "Terjadi kesalahan server."));
    }
  };
}
