// TA6 M1: fail the build when the VALUE of a server secret appears anywhere in the build output (client chunks, server
// chunks, traces). Values come from this build's environment (+ .env.local when present, as Next loads it); NEXT_PUBLIC_* are
// public by design and skipped. Prints variable and file names only — never a value. Also flags well-known key shapes in
// client chunks. This is a build-output check, not a full security audit.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const env = { ...process.env };
if (existsSync(".env.local"))
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
const secrets = Object.entries(env).filter(([k, v]) => !k.startsWith("NEXT_PUBLIC_") && /KEY|SECRET|TOKEN|PASSWORD|SERVICE_ROLE/.test(k) && v && v.length >= 12);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(".next").filter((f) => !f.includes("/cache/"));
const hits = [];
for (const f of files) {
  const s = readFileSync(f, "latin1");
  for (const [k, v] of secrets) if (s.includes(v)) hits.push(`${k} in ${f}`);
  if (f.startsWith(".next/static/") && /\bsk-(proj-)?[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9_-]{10,}|"role"\s*:\s*"service_role"/.test(s)) hits.push(`key-shaped string in ${f}`);
}
if (hits.length) {
  console.error(`secret values in build output:\n- ${hits.join("\n- ")}`);
  process.exit(1);
}
console.log(`bundle secret check: ${secrets.length} secret values, ${files.length} files, none found`);
