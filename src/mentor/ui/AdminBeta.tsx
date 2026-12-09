"use client";
import Link from "next/link";
import { Wordmark } from "./Appearance";
import { useEffect, useState } from "react";

type List = { cap: number; active: number; terms_version?: string; accounts: { user_id: string; email: string; status: "active" | "paused"; added_at: string; consented: boolean; consented_version?: string | null }[];
  deletion_requests?: { email: string; requested_at: string; note: string }[] };

export default function AdminBeta() {
  const [list, setList] = useState<List | null>(null), [email, setEmail] = useState(""), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const call = async (init?: RequestInit) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/mentor/admin/beta", init), j = await r.json();
      if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
      setList(j);
      return true;
    } catch (e) { setMsg((e as Error).message); return false; } finally { setBusy(false); }
  };
  const apply = (op: "ADD" | "PAUSE" | "RESUME", to: string) => call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, email: to }) });
  useEffect(() => {
    fetch("/api/mentor/admin/beta").then(async (r) => { const j = await r.json(); if (r.ok) setList(j); else setMsg(j.message ?? `HTTP ${r.status}`); })
      .catch(() => setMsg("Daftar akun tidak dapat dimuat."));
  }, []);
  return (
    <main className="admin-beta">
      <p><Link href="/" aria-label="Luna AI — kembali ke Workspace"><Wordmark /></Link></p>
      <h1>Akses beta Luna AI</h1>
      <p className="small muted">Akun terverifikasi mendapat slot otomatis saat masuk selama masih ada slot (maksimal 7 aktif). Di sini admin bisa menambah, menjeda, atau mengaktifkan lagi akun. Menambah akun tidak mengirim undangan atau email; pengguna tetap harus menyetujui ketentuan sendiri. Setiap perubahan admin dicatat di audit.</p>
      {list && <p>Aktif {list.active}/{list.cap}</p>}
      <form onSubmit={async (e) => { e.preventDefault(); if (await apply("ADD", email)) setEmail(""); }}>
        <label htmlFor="beta-email">Email akun terverifikasi</label>
        <div className="row">
          <input id="beta-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <button className="primary" disabled={busy || !email}>Tambah ke beta</button>
        </div>
      </form>
      {msg && <p className="msg error" role="alert">{msg}</p>}
      <table>
        <thead><tr><th>Email</th><th>Status</th><th>Persetujuan</th><th></th></tr></thead>
        <tbody>{list?.accounts.map((a) => (
          <tr key={a.user_id}><td>{a.email}</td><td>{a.status === "active" ? "Aktif" : "Dijeda"}</td><td>{a.consented ? `Sudah (${list.terms_version})` : a.consented_version ? `Perlu ulang (terakhir ${a.consented_version})` : "Belum"}</td>
            <td><button type="button" disabled={busy} onClick={() => apply(a.status === "active" ? "PAUSE" : "RESUME", a.email)}>{a.status === "active" ? "Jeda" : "Aktifkan lagi"}</button></td></tr>
        ))}</tbody>
      </table>
      {/* D-103: requests are handled by hand (docs/IT_HANDOVER.md); deleting the Auth user removes the row with the account. */}
      <h2>Permintaan penghapusan akun</h2>
      {list?.deletion_requests?.length ? <ul>{list.deletion_requests.map((r) => <li key={r.email}>{r.email} · {new Date(r.requested_at).toLocaleString("id-ID")}{r.note ? ` · ${r.note}` : ""}</li>)}</ul>
        : <p className="small muted">Tidak ada permintaan terbuka.</p>}
    </main>
  );
}
