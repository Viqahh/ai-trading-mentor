import { Fragment, type ReactNode } from "react";

// D-103: the small Markdown subset models write in answers (bold, italic, inline code, links, lists, fenced code), rendered as
// React elements. Never HTML: raw tags stay visible text, and only https/http links become anchors. Unclosed markers stay as
// typed. Stored answers are rendered as they are (nothing rewritten), so old history with **text** shows bold after reload.
const INLINE = new RegExp([
  "`([^`\\n]+)`", // 1 code
  "\\*\\*(?=\\S)(.+?)(?<=\\S)\\*\\*", // 2 bold
  "(?<![\\w_])__(?=\\S)(.+?)(?<=\\S)__(?![\\w_])", // 3 bold
  "\\[([^\\]\\n]+)\\]\\(([^()\\s]+)\\)", // 4 label, 5 url
  "(?<![\\w*])\\*(?=[^\\s*])(.+?)(?<=[^\\s*])\\*(?![\\w*])", // 6 italic; "2 * 3" stays text
  "(?<![\\w_])_(?=[^\\s_])(.+?)(?<=[^\\s_])_(?![\\w_])", // 7 italic; snake_case stays text
].join("|"), "g");

export const safeHref = (u: string) => (/^https?:\/\/[^\s]+$/i.test(u) ? u : null);

export function inlineMd(text: string, key = "m"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0, i = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) out.push(<code key={k}>{m[1]}</code>);
    else if (m[2] !== undefined || m[3] !== undefined) out.push(<strong key={k}>{inlineMd(m[2] ?? m[3], k)}</strong>);
    else if (m[4] !== undefined) {
      const href = safeHref(m[5]);
      out.push(href ? <a key={k} href={href} target="_blank" rel="noopener noreferrer nofollow">{inlineMd(m[4], k)}</a> : <Fragment key={k}>{inlineMd(m[4], k)}</Fragment>);
    } else out.push(<em key={k}>{inlineMd(m[6] ?? m[7], k)}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export type Block = { kind: "p" | "h"; text: string } | { kind: "ul" | "ol"; items: string[] } | { kind: "pre"; text: string };

export function mdBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.split("\n");
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n], l = raw.trim();
    if (l.startsWith("```")) { // fenced code: kept verbatim; an unclosed fence runs to the end
      const body: string[] = [];
      while (++n < lines.length && !lines[n].trim().startsWith("```")) body.push(lines[n]);
      blocks.push({ kind: "pre", text: body.join("\n") });
      continue;
    }
    if (!l) continue;
    const ul = l.match(/^[-*•]\s+(.*)$/), ol = l.match(/^\d{1,3}[.)]\s+(.*)$/), h = l.match(/^#{1,6}\s+(.*)$/);
    const kind = ul ? "ul" : ol ? "ol" : null, prev = blocks.at(-1);
    if (kind) {
      const item = (ul ?? ol)![1];
      if (prev?.kind === kind) prev.items.push(item); else blocks.push({ kind, items: [item] });
    } else blocks.push(h ? { kind: "h", text: h[1] } : { kind: "p", text: l });
  }
  return blocks;
}

/** Answer text → paragraphs/lists. `suffix` (e.g. news citations) goes after the last paragraph or list item. */
export function Markdown({ text, suffix }: { text: string; suffix?: ReactNode }) {
  const blocks = mdBlocks(text);
  return blocks.map((b, i) => {
    const end = i === blocks.length - 1 ? suffix : null;
    if (b.kind === "pre") return <Fragment key={i}><pre className="md-code"><code>{b.text}</code></pre>{end}</Fragment>;
    if (!("items" in b)) {
      const body = inlineMd(b.text, String(i));
      return <p key={i}>{b.kind === "h" ? <strong>{body}</strong> : body}{end}</p>;
    }
    const n = b.items.length, items = b.items.map((x, j) => <li key={j}>{inlineMd(x, `${i}.${j}`)}{j === n - 1 && end}</li>);
    return b.kind === "ul" ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>;
  });
}
