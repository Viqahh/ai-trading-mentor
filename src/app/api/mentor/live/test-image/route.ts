import { readFileSync } from "node:fs";
import { CLEAR_FIXTURE } from "@/mentor/core/local-live";
import { route } from "../../handler";

// The synthetic, owner-REVIEWED test image (fixtures/ta3/clear.png): the only image the pilot sends to OpenAI.
export const GET = route(async () => new Response(readFileSync(CLEAR_FIXTURE), {
  headers: { "content-type": "image/png", "content-disposition": 'attachment; filename="clear.png"', "cache-control": "private, max-age=3600" },
}));
