// Expire image drafts (>24 h) and sent images (>30 days); skips images of an active turn. Idempotent; manual or local cron.
import { createClient } from "@supabase/supabase-js";

if (!process.env.SUPABASE_SERVICE_ROLE_KEY) process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data, error } = await db.rpc("mentor_expire_attachments");
if (error) throw new Error(error.message);
console.log(JSON.stringify(data));
