/**
 * Copied from src/ui/lib/chat/messages/copyableText.ts (desktop): keep the two in step.
 *
 * Parts of a message's plain text that a click copies (linkifyText in messageParser.ts): data customers send to be
 * pasted somewhere else. Pure: no React / DOM.
 *  - credential   the value after "TK:", "MK:", "user:", "pass:"… ("TK: abc123 MK: xyz" → "abc123", "xyz")
 *  - field        each part of "a | b | c" (account | password | mail… lines)
 *  - phone        Vietnamese phone numbers (0912 345 678, +84912345678) → copied without spaces / dots
 *  - bank         8-19 digit numbers (bank account), spaces / dashes between groups allowed → copied as digits only
 *  - code         order codes / ids: letters + digits, ≥ 5 characters (DH123456, ABC-998)
 * URLs, emails and @mentions are found by linkifyText itself, before this runs on the text between them.
 */

export type CopyKind = 'credential' | 'field' | 'phone' | 'bank' | 'code';

export interface CopyRange {
  start: number;
  end: number;
  /** What the click copies (may differ from the text shown: phone / bank without separators). */
  value: string;
  kind: CopyKind;
}

const CREDENTIAL_LABEL = /(?<![\p{L}\d])(?:tk|mk|tài khoản|mật khẩu|tai khoan|mat khau|user(?:name)?|pass(?:word)?|pw|pwd|acc(?:ount)?|login|email|mail|stk)\s*[:=]\s*/giu;
const PHONE = /(?<![\p{L}\d+])(?:\+84|84|0)[35789](?:[\s.]?\d){8}(?![\p{L}\d])/gu;
const BANK = /(?<![\p{L}\d.,])\d(?:[\s-]?\d){7,18}(?![\p{L}\d])/gu;
const CODE = /(?<![\p{L}\d_-])(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9_-]{4,39}(?![\p{L}\d_-])/gu;

/** "10h30", "8h", "15p": times / durations, not codes. */
const TIME_LIKE = /^\d{1,2}[hp]\d{0,2}$/i;

/** Value of a credential: up to the next space / separator. */
const CREDENTIAL_VALUE = /^[^\s|,;]+/u;

export function findCopyRanges(text: string): CopyRange[] {
  if (!text) return [];
  const found: CopyRange[] = [];
  const free = (start: number, end: number) => found.every(r => end <= r.start || start >= r.end);
  const add = (start: number, end: number, value: string, kind: CopyKind) => {
    if (end > start && value && free(start, end)) found.push({ start, end, value, kind });
  };

  // 1. "TK: value"
  for (const m of text.matchAll(CREDENTIAL_LABEL)) {
    const valueStart = (m.index ?? 0) + m[0].length;
    const value = CREDENTIAL_VALUE.exec(text.slice(valueStart))?.[0] || '';
    add(valueStart, valueStart + value.length, value, 'credential');
  }

  // 2. "a | b | c": every part of a line that has a pipe
  if (text.includes('|')) {
    let lineStart = 0;
    for (const line of text.split('\n')) {
      if (line.includes('|')) {
        let segStart = 0;
        for (const seg of line.split('|')) {
          const lead = seg.length - seg.trimStart().length;
          const value = seg.trim();
          if (value.length >= 2 && value.length <= 120) {
            const start = lineStart + segStart + lead;
            add(start, start + value.length, value, 'field');
          }
          segStart += seg.length + 1;
        }
      }
      lineStart += line.length + 1;
    }
  }

  // 3. Phone, 4. bank account, 5. code
  for (const m of text.matchAll(PHONE)) {
    const start = m.index ?? 0;
    add(start, start + m[0].length, m[0].replace(/[\s.]/g, ''), 'phone');
  }
  for (const m of text.matchAll(BANK)) {
    const start = m.index ?? 0;
    add(start, start + m[0].length, m[0].replace(/[\s-]/g, ''), 'bank');
  }
  for (const m of text.matchAll(CODE)) {
    if (TIME_LIKE.test(m[0])) continue;
    const start = m.index ?? 0;
    add(start, start + m[0].length, m[0], 'code');
  }

  return found.sort((a, b) => a.start - b.start);
}
