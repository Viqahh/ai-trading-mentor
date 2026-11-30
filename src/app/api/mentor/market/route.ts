import { loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { productionLive } from "@/mentor/core/production-live";
import { betaLive } from "@/mentor/core/beta-live";
import { MentorError } from "@/mentor/contracts/errors";
import { marketPayload } from "@/mentor/market/chat";
import { marketAccess, WATCHLIST, type Tf } from "@/mentor/market/data";
import { route } from "../handler";

// D-99 panels "Market" and "Aset aktif": read on demand (no client polling), from the shared cache; never a model call.
export const GET = route(async ({ req, db, userId }) => {
  const live = loadConfig().useTestProvider ? null : localLive() ?? previewLive(process.env, db) ?? betaLive(process.env, db) ?? productionLive(process.env, db);
  const deps = await marketAccess(db, userId, live?.scope);
  if (!deps) throw new MentorError("FEATURE_UNAVAILABLE", "Data market belum tersedia untuk akun ini.");
  const q = new URL(req.url).searchParams;
  if (q.get("view") === "active") return marketPayload({ kind: "ACTIVE", instruments: [], timeframe: "H1", explain: false }, deps);
  const symbol = q.get("symbol") ?? "", tf = q.get("tf") as Tf;
  if (!WATCHLIST.some((i) => i.symbol === symbol) || !["M15", "H1"].includes(tf)) throw new MentorError("INVALID_INPUT", "Instrumen atau timeframe tidak didukung.");
  return marketPayload({ kind: "VIEW", instruments: [symbol], timeframe: tf, explain: false }, deps);
});
