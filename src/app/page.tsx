import { loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { uploadCap } from "@/mentor/context/image";
import { adminDb } from "@/mentor/storage/supabase";
import MentorApp from "@/mentor/ui/MentorApp";

export const dynamic = "force-dynamic";

export default function Page() {
  const cfg = loadConfig();
  const live = cfg.useTestProvider ? null : localLive() ?? previewLive(process.env, adminDb());
  return <MentorApp testProvider={cfg.useTestProvider} imageEnabled={cfg.imageEnabled} liveScope={live?.scope ?? null} maxUploadBytes={uploadCap()} />;
}
