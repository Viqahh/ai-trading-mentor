import { route } from "../../handler";
import { deleteAttachment } from "@/mentor/service";
export const DELETE = route(({ db, userId, params }) => deleteAttachment(db, userId, params.id));
