import { notFound } from "next/navigation";
import { isAdmin } from "@/mentor/auth/admin";
import { sessionUserId } from "@/mentor/storage/supabase";
import AdminBeta from "@/mentor/ui/AdminBeta";

export const dynamic = "force-dynamic";

// Rendered only for a server-recognised admin; the API checks the same gates again, so hiding the page is not the control.
export default async function AdminPage() {
  const userId = await sessionUserId();
  if (!userId || !isAdmin(userId)) notFound();
  return <AdminBeta />;
}
