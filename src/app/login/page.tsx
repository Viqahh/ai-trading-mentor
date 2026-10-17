import LoginForm from "@/mentor/ui/LoginForm";

const NOTICES: Record<string, string> = { link: "Tautan tidak valid, kedaluwarsa atau sudah dipakai. Minta tautan baru." };

export default async function Login({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <LoginForm notice={NOTICES[(await searchParams).notice ?? ""] ?? null} />;
}
