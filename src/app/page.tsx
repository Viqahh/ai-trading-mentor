import { loadConfig } from "@/mentor/core/config";
import MentorApp from "@/mentor/ui/MentorApp";

export const dynamic = "force-dynamic";

export default function Page() {
  const cfg = loadConfig();
  return <MentorApp testProvider={cfg.useTestProvider} imageEnabled={cfg.imageEnabled} />;
}
