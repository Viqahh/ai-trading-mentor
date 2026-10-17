import { EmailForm } from "@/mentor/ui/AuthForms";

export default function Resend() {
  return <EmailForm title="Kirim ulang verifikasi" intro="Untuk akun yang belum diverifikasi." endpoint="/api/auth/resend" button="Kirim ulang" />;
}
