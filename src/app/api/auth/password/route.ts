import { setPassword } from "@/mentor/auth/service";
import { route } from "../../mentor/handler";

export const POST = route(({ body }) => setPassword(body));
