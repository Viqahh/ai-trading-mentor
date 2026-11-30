import { adminApply, adminList } from "@/mentor/auth/admin";
import { authClient } from "@/mentor/storage/supabase";
import { route } from "../../handler";

// The session client (user JWT), not the service-role db: the admin RPCs read the caller from auth.uid().
export const GET = route(async ({ userId }) => adminList(await authClient(), userId));
export const POST = route(async ({ userId, body }) => adminApply(await authClient(), userId, body), { rate: "write" });
