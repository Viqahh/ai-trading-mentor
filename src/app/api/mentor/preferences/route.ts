import { getPreferences, savePreferences } from "@/mentor/service";
import { route } from "../handler";

export const GET = route(({ db, userId }) => getPreferences(db, userId));
export const PUT = route(({ db, userId, body }) => savePreferences(db, userId, body));
