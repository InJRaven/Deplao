/**
 * Boss endpoints used by the app (routes: src/services/http/HttpRelayService.ts, handlers/RestApiHandlers.ts in the desktop app).
 */
import { api, buildUrl, authHeaders } from './client';
import type { Account, Conversation, Message, ChatFolder, ChatFolderThread } from '../types';

export interface LoginResult {
  token: string;
  employee: { employee_id: string; display_name: string; username: string; assigned_accounts: string[] };
}

export async function login(bossUrl: string, username: string, password: string): Promise<LoginResult> {
  const res = await fetch(`${bossUrl.replace(/\/+$/, '')}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !json?.success || !json?.token) {
    throw new Error(json?.error || (res.status === 401 ? 'Sai tài khoản hoặc mật khẩu' : `Không kết nối được (HTTP ${res.status})`));
  }
  return { token: json.token, employee: json.employee };
}

export interface BootData {
  accounts: Account[];
  byAccount: Record<string, { conversations: Conversation[]; totalConversations: number; pinnedConversations?: string[] }>;
  serverTime: number;
}

export async function getBoot(): Promise<BootData> {
  const res = await api<{ data: BootData }>('/api/boot');
  return res.data;
}

export interface ConversationQuery {
  zaloId: string;
  limit?: number;
  offset?: number;
  search?: string;
  unreadOnly?: boolean;
  folderId?: number;
  excludeFolderThreads?: boolean;
  labelId?: number;
  contactType?: 'user' | 'group';
  unrepliedOnly?: boolean;
  othersOnly?: boolean;
  excludeOthers?: boolean;
  fromTs?: number;
  toTs?: number;
}

export async function getConversations(q: ConversationQuery): Promise<{ items: Conversation[]; hasMore: boolean }> {
  const res = await api<any>('/api/query/conversations/filtered', {
    query: {
      zaloId: q.zaloId,
      limit: q.limit ?? 50,
      offset: q.offset ?? 0,
      search: q.search,
      unreadOnly: q.unreadOnly ? 'true' : undefined,
      folderId: q.folderId,
      excludeFolderThreads: q.excludeFolderThreads ? 'true' : undefined,
      localLabelIds: q.labelId,
      contactType: q.contactType,
      unrepliedOnly: q.unrepliedOnly ? 'true' : undefined,
      othersOnly: q.othersOnly ? 'true' : undefined,
      excludeOthers: q.excludeOthers ? 'true' : undefined,
      fromTs: q.fromTs,
      toTs: q.toTs,
    },
  });
  const items: Conversation[] = res?.data?.items || res?.data || [];
  return { items, hasMore: !!res?.pagination?.hasMore || items.length >= (q.limit ?? 50) };
}

export async function getConversation(zaloId: string, contactId: string): Promise<Conversation | null> {
  const res = await api<any>(`/api/query/conversations/${encodeURIComponent(contactId)}`, { query: { zaloId } });
  return res?.data || null;
}

/** Newest first from the Boss; `before` = timestamp cursor for older pages. */
export async function getMessages(zaloId: string, threadId: string, before?: number, limit = 40): Promise<Message[]> {
  const res = await api<any>('/api/query/messages', { query: { zaloId, threadId, limit, before } });
  return res?.data?.items || [];
}

/** Messages after a timestamp, oldest first. */
export async function getMessagesAfter(zaloId: string, threadId: string, after: number): Promise<Message[]> {
  const res = await api<any>('/api/query/messages/after', { query: { zaloId, threadId, after, limit: 100 } });
  return res?.data?.items || [];
}

export async function markRead(zaloId: string, contactId: string): Promise<void> {
  await api('/api/command/messages/mark-read', { method: 'POST', body: { zaloId, contactId } });
}

export async function getChatFolders(): Promise<{ folders: ChatFolder[]; threads: ChatFolderThread[] }> {
  const res = await api<any>('/api/query/chat-folders');
  return { folders: res?.data?.folders || [], threads: res?.data?.threads || [] };
}

/** Zalo action run by the Boss on the account's session (POST /api/proxy/action). */
export async function proxy<T = any>(channel: string, zaloId: string, params: Record<string, unknown>): Promise<T> {
  const res = await api<any>('/api/proxy/action', {
    method: 'POST',
    body: { channel, params: { ...params, zaloId, auth: { accountId: zaloId } } },
  });
  if (res && (res.error || res.success === false)) throw new Error(res.error || 'Gửi thất bại');
  return res;
}

/** Uploads a local file (file:// uri) to the Boss media folder; returns the Boss path to pass to zalo:sendImage / sendFile. */
export async function uploadFile(zaloId: string, uri: string, name: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const res = await fetch(buildUrl('/api/media/upload'), {
    method: 'POST',
    headers: { ...authHeaders(), 'X-Filename': encodeURIComponent(name), 'X-Zalo-Id': zaloId, 'Content-Type': 'application/octet-stream' },
    body: blob,
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.bossPath) throw new Error(json?.error || `Tải lên thất bại (HTTP ${res.status})`);
  return json.bossPath;
}

// ── Contacts ──

export interface Friend {
  userId: string;
  displayName: string;
  avatar: string;
  phoneNumber?: string;
}

export async function getFriends(zaloId: string): Promise<Friend[]> {
  const res = await api<any>('/api/query/friends', { query: { zaloId } });
  return res?.data?.items || res?.data || [];
}

// ── Labels (local labels of the Boss) ──

export interface Label {
  id: number;
  name: string;
  color: string;
  text_color?: string;
  emoji?: string;
}

export async function getLabels(zaloId: string): Promise<Label[]> {
  const res = await api<any>('/api/query/labels', { query: { zaloId } });
  return (res?.data?.items || res?.data || []).filter((l: any) => l.is_active !== 0);
}

export async function getLabelThreads(zaloId: string): Promise<{ label_id: number; thread_id: string }[]> {
  const res = await api<any>('/api/query/label-threads', { query: { zaloId } });
  return res?.data?.items || res?.data || [];
}

export async function setThreadLabel(zaloId: string, threadId: string, label: Label, on: boolean, isGroupThread: boolean): Promise<void> {
  const params = { zaloId, threadId, labelId: label.id, threadType: isGroupThread ? 1 : 0, labelText: label.name, labelColor: label.color, labelEmoji: label.emoji };
  if (on) await api('/api/command/label-threads', { method: 'POST', body: params });
  else await api('/api/command/label-threads', { method: 'DELETE', query: { zaloId, threadId, labelId: label.id } });
}

// ── Pins, unread, folders ──

export async function getPinned(zaloId: string): Promise<string[]> {
  const res = await api<any>('/api/query/pinned-conversations', { query: { zaloId } });
  return (res?.data?.items || res?.data || []).map(String);
}

export async function setPinned(zaloId: string, threadId: string, isPinned: boolean): Promise<void> {
  await api('/api/command/pinned-conversations', { method: 'POST', body: { zaloId, threadId, isPinned } });
}

export async function markUnread(zaloId: string, contactId: string): Promise<void> {
  await api('/api/command/conversations/mark-unread', { method: 'POST', body: { zaloId, contactId } });
}

export async function setFolderThread(zaloId: string, folderId: number, threadId: string, add: boolean): Promise<void> {
  await api('/api/command/chat-folders/threads', { method: 'POST', body: { zaloId, folderId, add: add ? [threadId] : [], remove: add ? [] : [threadId] } });
}

// ── Quick messages, notes, media ──

export interface QuickMessage {
  id: number;
  keyword: string;
  title: string;
}

export async function getQuickMessages(zaloId: string): Promise<QuickMessage[]> {
  const res = await api<any>('/api/query/quick-messages', { query: { zaloId } });
  return res?.data?.items || res?.data || [];
}

export interface Note {
  id: number;
  content: string;
  created_at?: number;
  updated_at?: number;
}

export async function getNotes(zaloId: string, contactId: string): Promise<Note[]> {
  const res = await api<any>('/api/query/crm/notes', { query: { zaloId, contactId } });
  return res?.data?.items || res?.data || [];
}

export async function saveNote(zaloId: string, contactId: string, content: string, isGroupThread: boolean, id?: number): Promise<void> {
  const note = { ...(id ? { id } : {}), contact_id: contactId, contact_type: isGroupThread ? 'group' : 'user', content, topic_id: null };
  await api('/api/command/crm/notes', { method: 'POST', body: { zaloId, note } });
}

export async function getMediaMessages(zaloId: string, threadId: string, limit = 60): Promise<Message[]> {
  const res = await api<any>('/api/query/messages/media', { query: { zaloId, threadId, limit } });
  return res?.data?.items || res?.data || [];
}

export async function getFileMessages(zaloId: string, threadId: string, limit = 60): Promise<Message[]> {
  const res = await api<any>('/api/query/messages/file', { query: { zaloId, threadId, limit } });
  return res?.data?.items || res?.data || [];
}

// ── Message actions (same payloads as src/services/api/channels/ChannelActions.ts) ──

const threadTypeOf = (m: Message) => Number((m as any).thread_type) || 0;

export function quotePayload(m: Message): string {
  let content: unknown = m.content || '';
  if (typeof content === 'string' && content.trim().startsWith('{')) { try { content = JSON.parse(content); } catch { /* keep the string */ } }
  return JSON.stringify({
    content,
    msgType: m.msg_type || 'webchat',
    propertyExt: (m as any).property_ext ?? undefined,
    uidFrom: m.sender_id || '',
    msgId: String(m.msg_id || ''),
    cliMsgId: String(m.cli_msg_id || m.msg_id || ''),
    ts: String(m.timestamp || Date.now()),
    ttl: 0,
  });
}

export async function react(zaloId: string, m: Message, reactionType: string): Promise<void> {
  const message = JSON.stringify({ data: { msgId: m.msg_id, cliMsgId: m.cli_msg_id || m.msg_id }, threadId: m.thread_id, type: threadTypeOf(m) });
  await proxy('zalo:addReaction', zaloId, { reactionType, message });
}

export async function undo(zaloId: string, m: Message): Promise<void> {
  const mine = !!(m.is_sent || m.is_self);
  const message = JSON.stringify({
    data: { msgId: m.msg_id, cliMsgId: m.cli_msg_id || m.msg_id, ...(!mine && m.sender_id ? { uidFrom: m.sender_id } : {}) },
    threadId: m.thread_id,
    type: threadTypeOf(m),
  });
  await proxy('zalo:undoMessage', zaloId, { message });
  await api('/api/command/messages/mark-recalled', { method: 'POST', body: { zaloId, msgId: m.msg_id, threadId: m.thread_id } }).catch(() => {});
}

export interface GroupMember {
  member_id: string;
  display_name: string;
  avatar: string;
  role?: number;
}

export async function getGroupMembers(zaloId: string, groupId: string): Promise<GroupMember[]> {
  const res = await api<any>('/api/query/groups/members', { query: { zaloId, groupId } });
  return res?.data?.items || res?.data || [];
}
