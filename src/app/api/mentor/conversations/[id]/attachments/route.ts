import { route } from "../../../handler";
import { uploadAttachment } from "@/mentor/service";
export const POST = route(({ db, userId, params, body }) => uploadAttachment(db, userId, params.id, body as { mime: string; data: Buffer }), { accept: "image", rate: "upload" });
