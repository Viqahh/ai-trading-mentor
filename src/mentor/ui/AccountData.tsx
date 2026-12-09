"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "./Appearance";

/** D-103 "Kontak & data": the operator's address (from the server) and a deletion request for this account only. */
export default function AccountData({ contact }: { contact: string | null }) {
  const [at, setAt] = useState<string | null | undefined>(undefined), [note, setNote] = useState(""), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/mentor/account").then((r) => r.json()).then((j) => setAt(j.requested_at ?? null)).catch(() => setAt(null)); }, []);
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/mentor/account", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) }), j = await r.json();
      if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
      setAt(j.requested_at);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="app">
      <header className="topbar"><Link href="/" className="logo" aria-label="Luna AI — kembali ke Workspace"><Wordmark /></Link></header>
      <main className="account-page">
        <h1>Kontak &amp; data</h1>
        <section>
          <h2>Kontak pengelola</h2>
          {contact ? <p>Pertanyaan tentang Luna AI, akses beta, atau datamu: <a href={`mailto:${contact}`}>{contact}</a></p>
            : <p className="muted">Alamat kontak resmi belum ditetapkan pengelola. Permintaan penghapusan di bawah tetap tercatat.</p>}
        </section>
        <section>
          <h2>Hapus akun dan data</h2>
          <p className="small">Permintaan ini dicatat untuk akun yang sedang masuk saja. Pengelola menghapus akun beserta percakapan, gambar, preferensi, dan slot beta secara manual. Catatan biaya pemakaian AI disimpan tanpa isi percakapan untuk pertanggungjawaban biaya.</p>
          {at === undefined ? <p className="small muted">Memuat…</p> : at ? (
            <p role="status">Permintaan penghapusan tercatat sejak {new Date(at).toLocaleString("id-ID")}. Tidak perlu mengirim ulang.</p>
          ) : (
            <>
              <label className="small" htmlFor="del-note">Catatan untuk pengelola (opsional)</label>
              <textarea id="del-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              <button type="button" disabled={busy} onClick={send}>Minta penghapusan akun</button>
            </>
          )}
          {msg && <p className="msg error" role="alert">{msg}</p>}
        </section>
      </main>
    </div>
  );
}
