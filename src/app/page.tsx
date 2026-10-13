import { loadConfig } from "@/mentor/core/config";
import { localLive } from "@/mentor/core/local-live";
import MentorApp from "@/mentor/ui/MentorApp";

export const dynamic = "force-dynamic";

export default function Page() {
  const cfg = loadConfig();
  const live = cfg.useTestProvider ? null : localLive();
  return <MentorApp testProvider={cfg.useTestProvider} imageEnabled={cfg.imageEnabled} liveScope={live?.scope ?? null} />;
}
