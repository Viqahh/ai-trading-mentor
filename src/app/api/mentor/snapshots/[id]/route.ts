import { route } from "../../handler";
import { getSnapshot } from "@/mentor/service";
export const GET = route(({ db, userId, params }) => getSnapshot(db, userId, params.id));
