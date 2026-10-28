"use client";
import { useState } from "react";
import { passwordProblem } from "../auth/policy";
import { ThemeSelect, Wordmark } from "./Appearance";

type Answer = { ok?: boolean; message?: string; code?: string };
/** Never throws (review F2): status 0 = no answer from the server (offline, aborted, timeout); the caller decides what that means. */
async function post(path: string, body: object): Promise<Answer & { status: number }> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const a: Answer & { status: number } = { ...(await r.json().catch(() => ({}))), status: r.status };
    const wait = Number(r.headers.get("retry-after"));
    if (r.status === 429 && wait > 0) a.message = `Terlalu banyak permintaan. Coba lagi dalam ${waitText(wait)}.`;
    return a;
  } catch {
    return { status: 0 };
  }
}
/** Retry-After seconds → "45 detik" / "12 menit" (rounded up, so the user never retries too early). */
const waitText = (s: number) => (s < 90 ? `${Math.ceil(s)} detik` : `${Math.ceil(s / 60)} menit`);
const OFFLINE = "Koneksi terputus. Periksa jaringan lalu coba lagi.";
// A lost answer to a password change: it may or may not have been saved; never resend it automatically.
const PASSWORD_UNKNOWN = "Koneksi terputus sebelum server menjawab, jadi belum pasti password baru tersimpan. Coba masuk dengan password baru; bila gagal, minta tautan baru.";

/** One e-mail field → a generic answer (signup, resend verification, forgot password). */
export function EmailForm({ title, intro, endpoint, button, extra }: { title: string; intro: string; endpoint: string; button: string; extra?: React.ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const r = await post(endpoint, { email: new FormData(e.currentTarget).get("email") });
    setBusy(false);
    setMsg({ text: r.status === 0 ? OFFLINE : r.message ?? "Terjadi kesalahan. Coba lagi.", error: !r.ok });
  }
  return (
    <main className="login">
      <header className="auth-theme"><ThemeSelect /></header>
      <form onSubmit={submit} aria-labelledby="auth-title">
        <p className="auth-brand"><Wordmark /></p>
        <h1 id="auth-title">{title}</h1>
        <p className="muted">{intro}</p>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        {msg && <p role={msg.error ? "alert" : "status"} className={msg.error ? "error" : "notice"}>{msg.text}</p>}
        <button className="primary" disabled={busy}>{busy ? "Mengirim…" : button}</button>
        {extra}
        <p className="muted"><a href="/login">Kembali ke halaman masuk</a></p>
      </form>
    </main>
  );
}

/** New password after a verification or recovery link (the server checks the link session and the policy). */
export function PasswordForm({ isNew }: { isNew: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    const problem = passwordProblem(password) ?? (password !== f.get("confirm") ? "Konfirmasi password tidak sama." : null);
    if (problem) return setError(problem);
    setBusy(true);
    const r = await post("/api/auth/password", { password });
    setBusy(false);
    if (r.ok) window.location.replace("/");
    else setError(r.status === 0 ? PASSWORD_UNKNOWN : r.status === 401 ? "Tautan sudah kedaluwarsa atau sudah dipakai. Minta tautan baru." : r.message ?? "Terjadi kesalahan. Coba lagi.");
  }
  return (
    <main className="login">
      <header className="auth-theme"><ThemeSelect /></header>
      <form onSubmit={submit} aria-labelledby="pw-title">
        <p className="auth-brand"><Wordmark /></p>
        <h1 id="pw-title">{isNew ? "Buat password" : "Password baru"}</h1>
        <p className="muted">Minimal 8 karakter, berisi huruf dan angka.{isNew ? "" : " Sesi di perangkat lain akan dikeluarkan."}</p>
        <label>
          Password baru
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label>
          Ulangi password
          <input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        {error && <p role="alert" className="error">{error} <a href="/login">Masuk</a> · <a href="/forgot">Lupa password</a></p>}
        <button className="primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan password"}</button>
      </form>
    </main>
  );
}
