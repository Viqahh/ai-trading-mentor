import { getProvider, loadConfig } from "@/mentor/core/config";
import { localLive, previewLive } from "@/mentor/core/local-live";
import { productionLive } from "@/mentor/core/production-live";
import { betaLive, pickNewsSearch } from "@/mentor/core/beta-live";
import type { Attempt } from "@/mentor/core/local-live";
import { MentorError } from "@/mentor/contracts/errors";
import { runTurn } from "@/mentor/service";
import { braveNews } from "@/mentor/news";
import { marketConfig, marketAccess } from "@/mentor/market/data";
import { route } from "../../../handler";

export const maxDuration = 60;

export const POST = route(async ({ req, db, userId, params, body, requestId }) => {
  const cfg = loadConfig();
  // Real OpenAI only through a budgeted permit (local smoke/trial or hosted preview, D-61); a bare key is never used directly.
  const live = cfg.useTestProvider ? null : localLive() ?? previewLive(process.env, db) ?? betaLive(process.env, db) ?? productionLive(process.env, db);
  if (live?.origin && req.headers.get("origin") !== live.origin) throw new MentorError("FORBIDDEN", "Origin tidak diizinkan.");
  const attempt: Attempt = {};
  const newsSearch = pickNewsSearch(live, process.env, userId, attempt, (key) => braveNews(key));
  const market = await marketAccess(db, userId, live);
  return runTurn(db, userId, params.id, body, { cfg: live ? { ...cfg, requireResolvedModel: true } : cfg,
    provider: cfg.useTestProvider ? getProvider(cfg) : null, live, requestId, attempt, newsSearch, market,
    marketRestricted: !market && marketConfig().enabled && !marketConfig().killed }); // D-103: internal-only data, told plainly
}, { rate: "turn" });
