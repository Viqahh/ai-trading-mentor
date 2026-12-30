"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";
import { safeNext } from "../auth/policy";
import { ThemeSelect, Wordmark } from "./Appearance";


export default function LoginForm({ notice }: { notice: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get("email")), password: String(f.get("password")) });
    setBusy(false);
    if (error) setError("Email atau password salah.");
    else window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
  }
  return (
    <main className="login">
      <header className="auth-theme"><ThemeSelect /></header>
      <form onSubmit={submit} aria-labelledby="login-title">
        <h1 id="login-title"><Wordmark /></h1>
        <p className="muted">Mentor belajar trading · beta</p>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status" className="notice">{notice} <a href="/signup/resend">Kirim ulang verifikasi</a> · <a href="/forgot">Atur ulang password</a></p>}
        <button className="primary" disabled={busy}>{busy ? "Masuk…" : "Masuk"}</button>
        <p className="muted"><a href="/forgot">Lupa password?</a> · <a href="/signup">Daftar</a></p>
      </form>
    </main>
  );
}
