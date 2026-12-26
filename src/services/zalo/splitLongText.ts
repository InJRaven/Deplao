/**
 * Zalo drops a text message longer than about 2000 characters: sendMessage succeeds but the recipient never gets it
 * (forwarding works because it is another API). Long text is sent as several messages, cut at paragraph / line / word
 * boundaries, with styles and mentions moved to the part they fall in.
 */

export const ZALO_TEXT_LIMIT = 2000;

export interface TextStyle { start: number; len: number; st: string; [k: string]: any }
export interface TextMention { pos: number; len: number; uid: string; [k: string]: any }
export interface TextPart { msg: string; styles?: TextStyle[]; mentions?: TextMention[] }

/** End index (exclusive) of the next part starting at `from`: the last blank line, line break or space within the limit. */
function cutAt(text: string, from: number, limit: number, mentions: TextMention[]): number {
    if (text.length - from <= limit) return text.length;
    const max = from + limit;
    const window = text.slice(from, max);
    let cut = -1;
    for (const sep of ['\n\n', '\n', ' ']) {
        const i = window.lastIndexOf(sep);
        // Not too early: a part should use at least half the limit
        if (i >= limit / 2) { cut = from + i + sep.length; break; }
    }
    if (cut < 0) cut = max;
    // Never split a surrogate pair (emoji)
    const code = text.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
    // Never split a mention: cut before it
    for (const m of mentions) {
        if (m.pos < cut && m.pos + m.len > cut && m.pos > from) cut = m.pos;
    }
    return cut;
}

export function splitLongText(
    msg: string,
    styles?: TextStyle[] | null,
    mentions?: TextMention[] | null,
    limit = ZALO_TEXT_LIMIT,
): TextPart[] {
    const allMentions = mentions || [];
    if (msg.length <= limit) return [{ msg, ...(styles ? { styles } : {}), ...(mentions ? { mentions } : {}) }];
    const parts: TextPart[] = [];
    let from = 0;
    while (from < msg.length) {
        const end = cutAt(msg, from, limit, allMentions);
        const raw = msg.slice(from, end);
        // Trim the line breaks / spaces left at the edges; offsets shift by the trimmed start
        const lead = raw.length - raw.trimStart().length;
        const body = raw.trim();
        if (body) {
            const start = from + lead;
            const stop = start + body.length;
            const partStyles = (styles || [])
                .map(s => {
                    const a = Math.max(s.start, start);
                    const b = Math.min(s.start + s.len, stop);
                    return b > a ? { ...s, start: a - start, len: b - a } : null;
                })
                .filter((s): s is TextStyle => s !== null);
            const partMentions = allMentions
                .filter(m => m.pos >= start && m.pos + m.len <= stop)
                .map(m => ({ ...m, pos: m.pos - start }));
            parts.push({
                msg: body,
                ...(partStyles.length ? { styles: partStyles } : {}),
                ...(partMentions.length ? { mentions: partMentions } : {}),
            });
        }
        from = end;
    }
    return parts;
}
