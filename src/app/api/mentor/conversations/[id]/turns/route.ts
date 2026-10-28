import { getProvider, loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { productionLive } from "@/mentor/core/production-live";
import { MentorError } from "@/mentor/contracts/errors";
import { runTurn } from "@/mentor/service";
import { braveNews } from "@/mentor/news";
import { route } from "../../../handler";

export const maxDuration = 60;

export const POST = route(({ req, db, userId, params, body, requestId }) => {
  const cfg = loadConfig();
  // Real OpenAI only through a budgeted permit (local smoke/trial or hosted preview, D-61); a bare key is never used directly.
  const live = cfg.useTestProvider ? null : localLive() ?? previewLive(process.env, db) ?? productionLive(process.env, db);
  if (live?.origin && req.headers.get("origin") !== live.origin) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
  return runTurn(db, userId, params.id, body, { cfg: live ? { ...cfg, requireResolvedModel: true } : cfg,
    provider: cfg.useTestProvider ? getProvider(cfg) : null, live, requestId,
    newsSearch: process.env.MENTOR_NEWS_SEARCH_ENABLED === "on" && process.env.BRAVE_SEARCH_API_KEY
      ? braveNews(process.env.BRAVE_SEARCH_API_KEY) : null });
}, { rate: "turn" });
