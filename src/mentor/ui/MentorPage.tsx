import { loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { productionLive } from "@/mentor/core/production-live";
import { betaLive } from "@/mentor/core/beta-live";
import { uploadCap } from "@/mentor/context/image";
import { adminDb, sessionUserId } from "@/mentor/storage/supabase";
import MentorApp from "@/mentor/ui/MentorApp";
import { cookies } from "next/headers";
import { historicalAccess } from "@/mentor/context/historical-access";
import { marketAccess, marketConfig } from "@/mentor/market/data";

/** Server part shared by Workspace (/) and Learning Hub (/learn): same permit answer, same conversation. */
export default async function MentorPage({ view }: { view: "workspace" | "hub" }) {
  const cfg = loadConfig();
  const live = cfg.useTestProvider ? null : localLive() ?? previewLive(process.env, adminDb()) ?? betaLive(process.env, adminDb()) ?? productionLive(process.env, adminDb());
  // The UI offers only what a send would be allowed to do now; every send is still checked again on the server.
  const userId = live || Boolean(process.env.VERCEL_ENV) ? await sessionUserId() : null;
  // e2e only (test provider, never with a live permit): a cookie stands in for the permit's answer to test the permission UI.
  const testAccess = cfg.useTestProvider ? (await cookies()).get("mentor_test_live_access")?.value : undefined;
  const liveAccess = live && userId ? await live.access(userId) : testAccess ? JSON.parse(testAccess) : null;
  // Market panels only where a send would be allowed market data (flag on; beta: active member with consent).
  const marketEnabled = Boolean(await marketAccess(adminDb(), userId ?? "local-demo", live));
  return <MentorApp view={view} marketEnabled={marketEnabled} marketScope={marketConfig().scope} marketRestricted={!marketEnabled && marketConfig().enabled && !marketConfig().killed} testProvider={cfg.useTestProvider} imageEnabled={cfg.imageEnabled} liveScope={live?.scope ?? null} liveAccess={liveAccess} maxUploadBytes={uploadCap()} historicalEnabled={historicalAccess(userId)} />;
}
