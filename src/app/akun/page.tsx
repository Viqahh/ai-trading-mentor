import { redirect } from "next/navigation";
import { contactEmail } from "@/mentor/auth/account";
import { sessionUserId } from "@/mentor/storage/supabase";
import AccountData from "@/mentor/ui/AccountData";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  if (!(await sessionUserId())) redirect("/login?next=/akun");
  return <AccountData contact={contactEmail()} />;
}
