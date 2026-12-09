import { cookies } from "next/headers";
import { loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { productionLive } from "@/mentor/core/production-live";
import { betaLive, selfEnroll, withEnrolment } from "@/mentor/core/beta-live";
import { authClient } from "@/mentor/storage/supabase";
import { MentorError } from "@/mentor/contracts/errors";
import { route } from "../handler";

// What the live permit allows this account now (the UI refreshes it after every send) and, POST, the tester's consent.
// Test provider: the e2e cookie stands in for the permit's answer (never with a live permit).
const permit = (db: Parameters<typeof previewLive>[1]) => (loadConfig().useTestProvider ? null : localLive() ?? previewLive(process.env, db) ?? betaLive(process.env, db) ?? productionLive(process.env, db));

export const GET = route(async ({ db, userId }) => {
  const live = permit(db);
  // D-103: a verified account takes a free beta slot itself (DB-side switch, auth.uid() of this session, max 7 active).
  if (live?.scope === "beta") return withEnrolment(await selfEnroll(await authClient()), await live.access(userId));
  if (live) return live.access(userId);
  const test = loadConfig().useTestProvider ? (await cookies()).get("mentor_test_live_access")?.value : undefined;
  return test ? JSON.parse(test) : null;
});

export const POST = route(async ({ db, userId, req, body }) => {
  const live = permit(db);
  if (!live?.consent) throw new MentorError("FEATURE_UNAVAILABLE", "Tidak ada uji AI nyata yang memerlukan persetujuan.");
  if (live.origin && req.headers.get("origin") !== live.origin) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
  // The handler has already read the JSON body (reading req again yields nothing).
  const version = (body as { terms_version?: unknown } | null)?.terms_version;
  await live.consent(userId, typeof version === "string" ? version : undefined);
  return live.access(userId);
}, { rate: "live" });
