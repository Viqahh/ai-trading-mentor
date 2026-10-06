import { route } from "../handler";
import { createSnapshot } from "@/mentor/service";
export const POST = route(({ db, userId, body }) => createSnapshot(db, userId, body));
