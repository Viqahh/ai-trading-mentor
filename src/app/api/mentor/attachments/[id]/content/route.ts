import { route } from "../../../handler";
import { getAttachmentContent } from "@/mentor/service";
export const GET = route(({ db, userId, params }) => getAttachmentContent(db, userId, params.id));
