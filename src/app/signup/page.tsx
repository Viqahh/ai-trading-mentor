import { signupAllowlist } from "@/mentor/auth/policy";
import { EmailForm } from "@/mentor/ui/AuthForms";

export const dynamic = "force-dynamic";

// The server decides (MENTOR_SIGNUP_ALLOWLIST); /api/auth/signup refuses on its own when signup is closed.
export default function Signup() {
  if (!signupAllowlist().length)
    return (
      <main className="login">
        <div>
          <h1>Pendaftaran belum dibuka</h1>
          <p className="muted">Akun saat ini hanya dibuat untuk pengguna yang diundang.</p>
          <p className="muted"><a href="/login">Kembali ke halaman masuk</a></p>
        </div>
      </main>
    );
  return (
    <EmailForm title="Daftar" intro="Pendaftaran terbatas untuk email yang diundang. Kami mengirim tautan verifikasi; password dibuat setelah email terverifikasi."
      endpoint="/api/auth/signup" button="Kirim tautan verifikasi" extra={<p className="muted"><a href="/signup/resend">Kirim ulang tautan verifikasi</a></p>} />
  );
}
