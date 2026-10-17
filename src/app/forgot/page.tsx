import { EmailForm } from "@/mentor/ui/AuthForms";

export default function Forgot() {
  return <EmailForm title="Lupa password" intro="Kami mengirim tautan untuk membuat password baru." endpoint="/api/auth/recover" button="Kirim tautan" />;
}
