import { getProvider, loadConfig } from "@/mentor/core/config";
import { runTurn } from "@/mentor/service";
import { route } from "../../../handler";

export const maxDuration = 60;

export const POST = route(({ db, userId, params, body, requestId }) => {
  const cfg = loadConfig();
  return runTurn(db, userId, params.id, body, { cfg, provider: getProvider(cfg), requestId });
});
