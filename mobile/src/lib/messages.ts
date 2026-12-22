/**
 * Reading Zalo message rows (same rules as the desktop: src/ui/lib/chat/messages/messageParser.ts, lib/media/localMedia.ts).
 */
import type { Message } from '../types';
import { getSession } from '../api/client';

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return value ?? null;
  try { return JSON.parse(value); } catch { return null; }
}

function paramsOf(parsed: any): any {
  const p = parsed?.params;
  return typeof p === 'string' ? parseJson(p) || {} : p || {};
}

export type MessageKind = 'text' | 'image' | 'video' | 'sticker' | 'file' | 'voice' | 'link' | 'other';

export function messageKind(m: Pick<Message, 'msg_type' | 'content'>): MessageKind {
  const t = String(m.msg_type || '');
  if (t === 'webchat' || t === 'text') {
    const parsed = parseJson(m.content);
    if (parsed && typeof parsed === 'object' && (parsed.href || parsed.thumb) && !parsed.title) return 'image';
    return 'text';
  }
  if (t === 'chat.photo' || t === 'photo' || t === 'image' || t === 'chat.gif') return 'image';
  if (t.includes('video')) return 'video';
  if (t.includes('sticker')) return 'sticker';
  if (t === 'share.file' || t === 'file') return 'file';
  if (t.includes('voice') || t === 'audio') return 'voice';
  if (t.includes('link')) return 'link';
  return 'other';
}

/** Text of a message (or of a conversation preview). */
export function messageText(content: string | null | undefined): string {
  if (!content || content === 'null') return '';
  const parsed = parseJson(content);
  if (parsed === null) return content;
  if (typeof parsed === 'string') return parsed;
  if (typeof parsed !== 'object') return String(parsed);
  if (typeof parsed.content === 'string') return parsed.content;
  if (typeof parsed.msg === 'string') return parsed.msg;
  if (typeof parsed.message === 'string') return parsed.message;
  if (typeof parsed.title === 'string' && parsed.title) return parsed.title;
  if (typeof parsed.description === 'string' && parsed.description) return parsed.description;
  return '';
}

/** Short preview for the conversation list / notifications. */
export function previewText(m: Pick<Message, 'msg_type' | 'content'>): string {
  switch (messageKind(m)) {
    case 'image': return '[Hình ảnh]';
    case 'video': return '[Video]';
    case 'sticker': return '[Sticker]';
    case 'voice': return '[Tin nhắn thoại]';
    case 'file': return `[File] ${messageText(m.content)}`.trim();
    default: return messageText(m.content) || '[Tin nhắn]';
  }
}

/** Boss file path → Boss media URL (needs the Authorization header). */
export function bossMediaUrl(filePath: string, zaloId?: string): string {
  if (!filePath) return '';
  if (/^https?:\/\//i.test(filePath)) return filePath;
  const { bossUrl } = getSession();
  const normalized = filePath.replace(/\\/g, '/');
  const match = normalized.match(/(?:^|\/)(media|_uploads|avatar)\/(.+)/);
  const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');
  if (match) return `${bossUrl}/api/${match[1]}/${enc(match[2])}`;
  const name = normalized.split('/').pop() || 'file';
  return zaloId ? `${bossUrl}/api/media/${encodeURIComponent(zaloId)}/misc/${encodeURIComponent(name)}` : '';
}

/** Image to show for a photo / sticker / video thumbnail: the copy saved on the Boss first, else the Zalo CDN link. */
export function imageUrl(m: Message): string {
  const local = parseJson(m.local_paths) || {};
  if (local.main) return bossMediaUrl(local.main, m.owner_zalo_id);
  if (local.thumb) return bossMediaUrl(local.thumb, m.owner_zalo_id);
  const parsed = parseJson(m.content);
  if (parsed && typeof parsed === 'object') {
    const p = paramsOf(parsed);
    const url = p?.hd || p?.rawUrl || parsed.thumb || parsed.href || parsed.url;
    if (url) return String(url);
  }
  const attachments = parseJson(m.attachments);
  if (Array.isArray(attachments) && attachments[0]) return attachments[0].url || attachments[0].href || attachments[0].thumb || '';
  return '';
}

export function fileInfo(m: Message): { name: string; url: string; size?: number } {
  const local = parseJson(m.local_paths) || {};
  const parsed = parseJson(m.content) || {};
  const p = paramsOf(parsed);
  const name = local.fileName || parsed.title || 'File';
  const url = local.file ? bossMediaUrl(local.file, m.owner_zalo_id) : (parsed.href || '');
  const size = Number(p?.fileSize) || undefined;
  return { name, url, size };
}

/** True for URLs on the Boss: they need the Authorization header. */
export function needsAuth(url: string): boolean {
  const { bossUrl } = getSession();
  return !!bossUrl && url.startsWith(bossUrl);
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const dm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return d.getFullYear() === now.getFullYear() ? dm : `${dm}/${d.getFullYear()}`;
}

export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Raw zca message of a live `event:message` → a row like the Boss database row, so it can be shown before the next REST load.
 * Only the fields the app displays.
 */
export function rowFromLive(zaloId: string, raw: any): Message | null {
  const data = raw?.data;
  if (!data || !raw?.threadId) return null;
  const content = typeof data.content === 'string' ? data.content : JSON.stringify(data.content ?? '');
  return {
    msg_id: String(data.msgId ?? ''),
    cli_msg_id: data.cliMsgId ? String(data.cliMsgId) : undefined,
    thread_id: String(raw.threadId),
    owner_zalo_id: zaloId,
    msg_type: String(data.msgType || 'webchat'),
    content,
    timestamp: Number(data.ts) || Date.now(),
    is_sent: raw.isSelf ? 1 : 0,
    is_self: raw.isSelf ? 1 : 0,
    is_recalled: 0,
    sender_id: String(data.uidFrom ?? ''),
    sender_name: String(data.dName ?? ''),
    attachments: null,
    local_paths: null,
  };
}
