import { deleteConversation, getConversation } from "@/mentor/service";
import { route } from "../../handler";

export const GET = route(({ db, userId, params, req }) => {
  const url = new URL(req.url);
  return getConversation(db, userId, params.id, url.searchParams.get("cursor"), Number(url.searchParams.get("limit")) || 25);
});

export const DELETE = route(({ db, userId, params }) => deleteConversation(db, userId, params.id));
