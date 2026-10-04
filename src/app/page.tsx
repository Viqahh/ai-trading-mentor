import { loadConfig } from "@/mentor/core/config";
import MentorApp from "@/mentor/ui/MentorApp";

export const dynamic = "force-dynamic";

export default function Page() {
  return <MentorApp testProvider={loadConfig().useTestProvider} />;
}
