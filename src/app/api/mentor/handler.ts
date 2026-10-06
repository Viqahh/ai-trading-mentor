import { ERRORS, MentorError } from "@/mentor/contracts/errors";
import { adminDb, sessionUserId } from "@/mentor/storage/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = { req: Request; body: unknown; db: SupabaseClient; userId: string; requestId: string; params: Record<string, string> };

/** Every route: same-origin check for mutations, session verified per request, typed error body. */
export function route(fn: (ctx: Ctx) => Promise<unknown>) {
  return async (req: Request, { params }: { params: Promise<Record<string, string>> }) => {
    const requestId = crypto.randomUUID();
    const fail = (e: MentorError) =>
      Response.json({ code: e.code, message: e.message, retryable: e.retryable, request_id: requestId }, { status: ERRORS[e.code].status });
    try {
      if (req.method !== "GET") {
        // Compare against the Host the browser sent (req.url may be normalized to another host name in dev).
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== req.headers.get("host")) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
      }
      // Read the (small, JSON-only) body before any other await: if the client cancels while we verify the
      // session, the request body may no longer be readable and an already-sent turn would be lost.
      let body: unknown = undefined;
      if (req.method === "POST" || req.method === "PUT") {
        // JSON only: a cross-site form cannot send application/json without a CORS preflight.
        if (!req.headers.get("content-type")?.startsWith("application/json"))
          throw new MentorError("MALFORMED", "Content-Type harus application/json.");
        try {
          body = await req.json();
        } catch {
          throw new MentorError("MALFORMED", "Body harus JSON.");
        }
      }
      const userId = await sessionUserId();
      if (!userId) throw new MentorError("UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
      return Response.json(await fn({ req, body, db: adminDb(), userId, requestId, params: await params }));
    } catch (e) {
      if (e instanceof MentorError) return fail(e);
      console.error(JSON.stringify({ event: "mentor_error", request_id: requestId, message: String(e) }));
      return fail(new MentorError("INTERNAL", "Terjadi kesalahan server."));
    }
  };
}
