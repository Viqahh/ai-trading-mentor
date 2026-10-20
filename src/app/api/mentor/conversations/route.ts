import { createConversation, listConversations } from "@/mentor/service";
import { route } from "../handler";

export const GET = route(({ db, userId }) => listConversations(db, userId));

export const POST = route(({ db, userId, body }) => {
  const title = (body as { title?: unknown } | undefined)?.title;
  return createConversation(db, userId, typeof title === "string" ? title : null);
});
