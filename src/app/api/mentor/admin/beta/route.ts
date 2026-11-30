import { adminApply, adminList } from "@/mentor/auth/admin";
import { route } from "../../handler";

export const GET = route(({ db, userId }) => adminList(db, userId));
export const POST = route(({ db, userId, body }) => adminApply(db, userId, body), { rate: "write" });
