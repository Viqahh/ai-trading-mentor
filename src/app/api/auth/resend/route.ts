import { resendVerification } from "@/mentor/auth/service";
import { route } from "../../mentor/handler";

export const POST = route(({ db, req, body }) => resendVerification(db, req, body), { public: true });
