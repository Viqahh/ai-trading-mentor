// D-68 semantic cache feasibility, offline only (no embedding/API call): lexical similarity on the reviewed pair set.
// Shows whether any threshold separates same-intent pairs from look-alike pairs with a different intent (negation, direction,
// detail, context). An embedding model would need the same test with the same rule: a pair that is not same-intent must miss.
// Run: npx tsx evals/semantic-cache-probe.ts
import { readFileSync } from "node:fs";

type Pair = { a: string; b: string; same_intent: boolean; kind: string };
const pairs: Pair[] = readFileSync("evals/semantic-cache-pairs.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const STOP = new Set(["apa", "itu", "sih", "ya", "yang", "dan", "di", "untuk", "artinya", "arti", "apaan", "kan", "jelaskan", "bedanya", "beda", "sama"]);
const toks = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}: ]/gu, " ").split(/\s+/).filter((t) => t && !STOP.has(t)));
const jaccard = (a: string, b: string) => { const x = toks(a), y = toks(b); const i = [...x].filter((t) => y.has(t)).length; return i / (x.size + y.size - i || 1); };

const scored = pairs.map((p) => ({ ...p, sim: Number(jaccard(p.a, p.b).toFixed(2)) }));
for (const p of scored) console.log(`${p.sim.toFixed(2)} ${p.same_intent ? "SAME" : "DIFF"} [${p.kind}] ${p.a} | ${p.b}`);
const minSame = Math.min(...scored.filter((p) => p.same_intent).map((p) => p.sim));
const falseHits = scored.filter((p) => !p.same_intent && p.sim >= minSame);
console.log(JSON.stringify({ pairs: scored.length, same: scored.filter((p) => p.same_intent).length, min_same_similarity: minSame,
  different_intent_at_or_above_it: falseHits.map((p) => p.kind) }));
