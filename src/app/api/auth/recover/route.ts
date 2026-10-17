import { recover } from "@/mentor/auth/service";
import { route } from "../../mentor/handler";

export const POST = route(({ db, req, body }) => recover(db, req, body), { public: true });
