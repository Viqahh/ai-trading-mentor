import { PasswordForm } from "@/mentor/ui/AuthForms";

export default async function SetPassword({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  return <PasswordForm isNew={(await searchParams).new === "1"} />;
}
