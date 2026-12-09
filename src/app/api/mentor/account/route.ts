import { deletionStatus, requestDeletion } from "@/mentor/auth/account";
import { authClient } from "@/mentor/storage/supabase";
import { route } from "../handler";

// Session client (user JWT): the deletion request is always the caller's own.
export const GET = route(async () => deletionStatus(await authClient()));
export const POST = route(async ({ body }) => requestDeletion(await authClient(), body), { rate: "write" });
