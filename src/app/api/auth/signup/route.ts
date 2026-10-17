import { signup } from "@/mentor/auth/service";
import { route } from "../../mentor/handler";

export const POST = route(({ db, req, body }) => signup(db, req, body), { public: true });
