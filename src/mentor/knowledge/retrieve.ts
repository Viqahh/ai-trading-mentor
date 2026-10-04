import lessons from "./lessons.json";

export type Lesson = {
  id: string;
  title: string;
  version: number;
  language: "id";
  status: "draft" | "approved" | "retired";
  source: string;
  reviewer: string | null;
  reviewed_at: string | null;
  keywords: string[];
  explanation: string;
  misconceptions: string[];
  example: string;
};

export const LESSONS = lessons as Lesson[];
// Bump when lessons.json changes. All lessons are draft until a human reviewer approves them.
export const KNOWLEDGE_VERSION = "lessons-0.1-draft";

/** Lexical top-k over approved lessons only. Draft lessons are never cited. */
export function retrieve(message: string, pool: Lesson[] = LESSONS, k = 3): Lesson[] {
  const text = message.toLowerCase();
  return pool
    .filter((l) => l.status === "approved")
    .map((l) => ({ l, score: l.keywords.filter((kw) => new RegExp(`(^|[^\\p{L}])${kw}($|[^\\p{L}])`, "u").test(text)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.l);
}
