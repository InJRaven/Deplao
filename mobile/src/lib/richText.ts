/**
 * Splits a message text into plain parts and tappable parts (links, emails, then the copyable values of copyableText.ts).
 * Same rules as linkifyText in the desktop app (src/ui/lib/chat/messages/messageParser.ts): tap copies, the link can also be opened.
 */
import { findCopyRanges } from './copyableText';

export type Segment =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; value: string; href: string }
  | { type: 'copy'; text: string; value: string };

const EMAIL = /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}/g;
const URL_RE = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|[a-zA-Z0-9._-]+\.(com|vn|net|org|io|dev|app|me|co|xyz|info|tv|gg|link|page|site|online|tech|store|fun|icu|top|cc)(?:\/[^\s<>"]*)?)/g;

/** Drops trailing punctuation and unbalanced closing brackets. */
function trimUrl(url: string): string {
  let u = url.replace(/[.,;:!?…'"»”’]+$/u, '');
  for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
    while (u.endsWith(close) && u.split(open).length < u.split(close).length) u = u.slice(0, -1);
  }
  return u;
}

export function splitRichText(text: string): Segment[] {
  if (!text) return [];
  const marks: { start: number; end: number; seg: Segment }[] = [];
  const free = (s: number, e: number) => marks.every(m => e <= m.start || s >= m.end);
  for (const m of text.matchAll(EMAIL)) {
    const s = m.index ?? 0;
    marks.push({ start: s, end: s + m[0].length, seg: { type: 'link', text: m[0], value: m[0], href: `mailto:${m[0]}` } });
  }
  for (const m of text.matchAll(URL_RE)) {
    const s = m.index ?? 0;
    const url = trimUrl(m[0]);
    if (!url.includes('.') || !free(s, s + url.length)) continue;
    marks.push({ start: s, end: s + url.length, seg: { type: 'link', text: url, value: url, href: /^https?:/i.test(url) ? url : `https://${url}` } });
  }
  marks.sort((a, b) => a.start - b.start);

  const out: Segment[] = [];
  const pushPlain = (chunk: string) => {
    let last = 0;
    for (const r of findCopyRanges(chunk)) {
      if (r.start > last) out.push({ type: 'text', text: chunk.slice(last, r.start) });
      out.push({ type: 'copy', text: chunk.slice(r.start, r.end), value: r.value });
      last = r.end;
    }
    if (last < chunk.length) out.push({ type: 'text', text: chunk.slice(last) });
  };
  let pos = 0;
  for (const m of marks) {
    if (m.start > pos) pushPlain(text.slice(pos, m.start));
    out.push(m.seg);
    pos = m.end;
  }
  if (pos < text.length) pushPlain(text.slice(pos));
  return out;
}
