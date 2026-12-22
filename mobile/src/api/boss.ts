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
