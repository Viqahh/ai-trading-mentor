import { getProvider, loadConfig } from "@/mentor/core/config";
import { localLive } from "@/mentor/core/local-live";
import { runTurn } from "@/mentor/service";
import { route } from "../../../handler";

export const maxDuration = 60;

export const POST = route(({ db, userId, params, body, requestId }) => {
  const cfg = loadConfig();
  // Real OpenAI only through the local budgeted permit (D-61); without it a real key is not used directly.
  const live = cfg.useTestProvider ? null : localLive();
  return runTurn(db, userId, params.id, body, { cfg: live ? { ...cfg, requireResolvedModel: true } : cfg,
    provider: cfg.useTestProvider ? getProvider(cfg) : null, live, requestId });
});
