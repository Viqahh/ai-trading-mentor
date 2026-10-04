// Local only: writes .env.local from `supabase status` and creates the two dev users from .env.example.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const parse = (text: string): Record<string, string> =>
  Object.fromEntries(text.split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));

const status = parse(execSync("npx supabase status -o env", { encoding: "utf8" }));
if (!status.API_URL?.startsWith("http://127.0.0.1")) throw new Error("Refusing: not a local Supabase stack");
const example = parse(readFileSync(".env.example", "utf8"));
const current = existsSync(".env.local") ? parse(readFileSync(".env.local", "utf8")) : {};
const env: Record<string, string> = {
  ...example,
  ...current,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
};
writeFileSync(".env.local", Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");

for (const email of [env.DEV_USER_A_EMAIL, env.DEV_USER_B_EMAIL]) {
  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password: env.DEV_USER_PASSWORD, email_confirm: true }),
  });
  console.log(email, res.ok ? "created" : `exists/skip (${res.status})`);
}
console.log(".env.local written");
