/**
 * Conversation lists, open conversation messages, chat folders, and live updates from the Boss socket.
 */
import { AppState } from 'react-native';
import { create } from 'zustand';
import * as api from '../api/boss';
import { onSocketEvent } from '../api/socket';
import type { BootData } from '../api/boss';
import type { ChatFolder, ChatFolderThread, Conversation, Message } from '../types';
import { isGroup } from '../types';
import { previewText, rowFromLive } from '../lib/messages';
import { clearThreadNotification, notifyMessage } from '../lib/notify';

/**
 * Conversation list filter, same as the desktop list (ConversationList: tabs + the ⋮ menu): they combine.
 * base: all / unread / unreplied (Chưa trả lời) / others (Khác, archived); kind: 1:1 or groups; label; folder; last N days.
 */
export interface ListFilter {
  base: 'all' | 'unread' | 'unreplied' | 'others';
  kind: 'all' | 'user' | 'group';
  labelId?: number;
  folderId?: number;
  days?: number;
}

export const MAIN_FILTER: ListFilter = { base: 'all', kind: 'all' };

/** Encoded filter (list cache key). */
export type ListTab = string;

export function encodeFilter(f: ListFilter): ListTab {
  return [f.base, f.kind, f.labelId || '', f.folderId || '', f.days || ''].join('.');
}

export function decodeFilter(tab: ListTab): ListFilter {
  const [base, kind, labelId, folderId, days] = tab.split('.');
  return {
    base: (['unread', 'unreplied', 'others'].includes(base) ? base : 'all') as ListFilter['base'],
    kind: (kind === 'user' || kind === 'group' ? kind : 'all'),
    labelId: Number(labelId) || undefined,
    folderId: Number(folderId) || undefined,
    days: Number(days) || undefined,
  };
}

/** Last N days including today, from 00:00 of the first day (desktop conversationDateRange.presetDateRange). */
function dayRange(days: number): { fromTs: number; toTs: number } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { fromTs: start.getTime(), toTs: end.getTime() };
}

export interface ListState {
  items: Conversation[];
  hasMore: boolean;
  loading: boolean;
}

const PAGE = 50;
const listKey = (zaloId: string, tab: ListTab, search: string) => `${zaloId}|${tab}|${search}`;
const threadKey = (zaloId: string, threadId: string) => `${zaloId}|${threadId}`;
const memberKey = (owner: string, threadId: string) => `${owner}_${threadId}`;

interface ChatState {
  lists: Record<string, ListState>;
  activeList: { zaloId: string; tab: ListTab; search: string } | null;
  folders: ChatFolder[];
  folderThreads: ChatFolderThread[];
  folderMembers: Set<string>;
  messages: Record<string, Message[]>;
  olderDone: Record<string, boolean>;
  openThread: { zaloId: string; threadId: string } | null;
  openIsGroup: boolean;

  clear: () => void;
  applyBoot: (boot: BootData) => void;
  loadFolders: () => Promise<void>;
  loadList: (zaloId: string, tab: ListTab, search: string, more?: boolean) => Promise<void>;
  findConversation: (zaloId: string, threadId: string) => Conversation | undefined;
  openConversation: (zaloId: string, threadId: string, isGroup?: boolean) => Promise<void>;
  closeConversation: () => void;
  loadOlder: () => Promise<void>;
  refreshOpenThread: () => void;
  sendText: (text: string, quote?: Message | null) => Promise<void>;
  react: (m: Message, emoji: string, reactionType: string) => Promise<void>;
  undo: (m: Message) => Promise<void>;
  markUnread: (zaloId: string, threadId: string) => Promise<void>;
  markRead: (zaloId: string, threadId: string) => Promise<void>;
  setFolder: (zaloId: string, folderId: number, threadId: string, add: boolean) => Promise<void>;
  reloadLatest: () => void;
  sendFile: (uri: string, name: string, kind: 'image' | 'file') => Promise<void>;
  attachLive: () => void;
}

let detachLive: (() => void) | null = null;
let listReloadTimer: ReturnType<typeof setTimeout> | null = null;
let markReadTimer: ReturnType<typeof setTimeout> | null = null;

function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const m of existing) if (!m.pending) byId.set(String(m.msg_id), m);
  for (const m of incoming) byId.set(String(m.msg_id), { ...byId.get(String(m.msg_id)), ...m });
  const merged = [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
  // Pending sends stay at the bottom until the Boss row arrives
  const pending = existing.filter(m => m.pending || m.failed);
  return [...merged, ...pending];
}

export const useChatStore = create<ChatState>((set, get) => ({
  lists: {},
  activeList: null,
  folders: [],
  folderThreads: [],
  folderMembers: new Set(),
  messages: {},
  olderDone: {},
  openThread: null,
  openIsGroup: false,

  clear() {
    set({ lists: {}, activeList: null, folders: [], folderThreads: [], folderMembers: new Set(), messages: {}, olderDone: {}, openThread: null });
  },

  applyBoot(_boot) {
    // The lists are loaded per tab through conversations/filtered (they hide folder chats); boot only refreshes the open list
    const active = get().activeList;
    if (active) void get().loadList(active.zaloId, active.tab, active.search);
  },

  async loadFolders() {
    try {
      const { folders, threads } = await api.getChatFolders();
      set({ folders, folderThreads: threads, folderMembers: new Set(threads.map(t => memberKey(t.owner_zalo_id, t.thread_id))) });
    } catch { /* old Boss without folders */ }
  },

  async loadList(zaloId, tab, search, more = false) {
    const key = listKey(zaloId, tab, search);
    const prev = get().lists[key];
    if (more && (!prev?.hasMore || prev.loading)) return;
    set(s => ({ activeList: { zaloId, tab, search }, lists: { ...s.lists, [key]: { items: prev?.items || [], hasMore: prev?.hasMore ?? true, loading: true } } }));
    const f = decodeFilter(tab);
    const { folderId, labelId } = f;
    const range = f.days ? dayRange(f.days) : undefined;
    try {
      const { items, hasMore } = await api.getConversations({
        zaloId,
        limit: PAGE,
        offset: more ? prev?.items.length || 0 : 0,
        search: search || undefined,
        unreadOnly: f.base === 'unread',
        unrepliedOnly: f.base === 'unreplied',
        // "Khác" (archived / strangers) is its own list; every other list leaves it out, like the desktop
        othersOnly: f.base === 'others',
        excludeOthers: f.base !== 'others',
        fromTs: range?.fromTs,
        toTs: range?.toTs,
        folderId,
        // Chats in a folder only show in their folder tab, or while searching (same as the desktop 26.12.4)
        excludeFolderThreads: folderId === undefined && labelId === undefined && !search,
        labelId,
        contactType: f.kind === 'all' ? undefined : f.kind,
      });
      set(s => {
        const base = more ? s.lists[key]?.items || [] : [];
        const seen = new Set(base.map(c => c.contact_id));
        return { lists: { ...s.lists, [key]: { items: [...base, ...items.filter(c => !seen.has(c.contact_id))], hasMore, loading: false } } };
      });
    } catch (e) {
      set(s => ({ lists: { ...s.lists, [key]: { items: s.lists[key]?.items || [], hasMore: false, loading: false } } }));
      throw e;
    }
  },

  findConversation(zaloId, threadId) {
    for (const [key, list] of Object.entries(get().lists)) {
      if (!key.startsWith(`${zaloId}|`)) continue;
      const found = list.items.find(c => c.contact_id === threadId);
      if (found) return found;
    }
    return undefined;
  },

  async openConversation(zaloId, threadId, isGroupThread) {
    set({ openThread: { zaloId, threadId }, openIsGroup: !!isGroupThread });
    clearThreadNotification(zaloId, threadId);
    const key = threadKey(zaloId, threadId);
    const rows = await api.getMessages(zaloId, threadId);
    set(s => ({
      messages: { ...s.messages, [key]: mergeMessages(s.messages[key] || [], rows) },
      olderDone: { ...s.olderDone, [key]: rows.length < 40 },
    }));
    markOpenThreadRead();
  },

  closeConversation() {
    set({ openThread: null });
  },

  async loadOlder() {
    const open = get().openThread;
    if (!open) return;
    const key = threadKey(open.zaloId, open.threadId);
    if (get().olderDone[key]) return;
    const current = (get().messages[key] || []).filter(m => !m.pending);
    const oldest = current[0]?.timestamp;
    if (!oldest) return;
    const rows = await api.getMessages(open.zaloId, open.threadId, oldest);
    set(s => ({
      messages: { ...s.messages, [key]: mergeMessages(s.messages[key] || [], rows) },
      olderDone: { ...s.olderDone, [key]: rows.length < 40 },
    }));
  },

  refreshOpenThread() {
    const open = get().openThread;
    if (!open) return;
    const key = threadKey(open.zaloId, open.threadId);
    const rows = (get().messages[key] || []).filter(m => !m.pending);
    const last = rows[rows.length - 1]?.timestamp;
    const load = last ? api.getMessagesAfter(open.zaloId, open.threadId, last) : api.getMessages(open.zaloId, open.threadId);
    load.then(newRows => set(s => {
      // A sent message is now on the Boss: drop the pending copies
      const hasSelf = newRows.some(r => r.is_self || r.is_sent);
      const existing = (s.messages[key] || []).filter(m => !(hasSelf && m.pending));
      return { messages: { ...s.messages, [key]: mergeMessages(existing, newRows) } };
    })).catch(() => {});
  },

  async sendText(text, quote) {
    const open = get().openThread;
    const body = text.trim();
    if (!open || !body) return;
    const conv = get().findConversation(open.zaloId, open.threadId);
    const tempId = `pending-${Date.now()}`;
    addPending(open, { msg_id: tempId, msg_type: 'webchat', content: body });
    try {
      await api.proxy('zalo:sendMessage', open.zaloId, {
        message: body,
        threadId: open.threadId,
        type: (conv ? isGroup(conv) : get().openIsGroup) ? 1 : 0,
        ...(quote ? { quote: api.quotePayload(quote) } : {}),
      });
      setTimeout(() => get().refreshOpenThread(), 600);
    } catch (e) {
      markFailed(open, tempId);
      throw e;
    }
  },

  async sendFile(uri, name, kind) {
    const open = get().openThread;
    if (!open) return;
    const conv = get().findConversation(open.zaloId, open.threadId);
    const tempId = `pending-${Date.now()}`;
    addPending(open, { msg_id: tempId, msg_type: kind === 'image' ? 'chat.photo' : 'share.file', content: JSON.stringify({ title: name, href: uri }) });
    try {
      const bossPath = await api.uploadFile(open.zaloId, uri, name);
      await api.proxy(kind === 'image' ? 'zalo:sendImage' : 'zalo:sendFile', open.zaloId, {
        filePath: bossPath,
        threadId: open.threadId,
        type: (conv ? isGroup(conv) : get().openIsGroup) ? 1 : 0,
      });
      setTimeout(() => get().refreshOpenThread(), 1500);
    } catch (e) {
      markFailed(open, tempId);
      throw e;
    }
  },

  async react(m, emoji, reactionType) {
    const key = threadKey(m.owner_zalo_id, m.thread_id);
    const me = m.owner_zalo_id;
    // Optimistic: my reaction replaces my previous one
    const patch = (row: Message): Message => {
      let r: any = {};
      try { r = row.reactions ? JSON.parse(row.reactions) : {}; } catch { r = {}; }
      const em: Record<string, { total: number; users: Record<string, number> }> = r.emoji || {};
      const prev = r.lastByUser?.[me];
      if (prev && em[prev]) {
        em[prev] = { total: Math.max(0, em[prev].total - 1), users: { ...em[prev].users } };
        delete em[prev].users[me];
        if (!em[prev].total) delete em[prev];
      }
      em[emoji] = { total: (em[emoji]?.total || 0) + 1, users: { ...(em[emoji]?.users || {}), [me]: 1 } };
      const total = Object.values(em).reduce((n, e) => n + e.total, 0);
      return { ...row, reactions: JSON.stringify({ total, lastReact: emoji, emoji: em, lastByUser: { ...(r.lastByUser || {}), [me]: emoji } }) };
    };
    set(s => ({ messages: { ...s.messages, [key]: (s.messages[key] || []).map(row => (row.msg_id === m.msg_id ? patch(row) : row)) } }));
    await api.react(m.owner_zalo_id, m, reactionType);
  },

  async undo(m) {
    await api.undo(m.owner_zalo_id, m);
    const key = threadKey(m.owner_zalo_id, m.thread_id);
    set(s => ({ messages: { ...s.messages, [key]: (s.messages[key] || []).map(row => (row.msg_id === m.msg_id ? { ...row, is_recalled: 1 } : row)) } }));
  },

  async markUnread(zaloId, threadId) {
    await api.markUnread(zaloId, threadId);
    setUnread(zaloId, threadId, 1);
  },

  async markRead(zaloId, threadId) {
    await api.markRead(zaloId, threadId);
    setUnread(zaloId, threadId, 0);
  },

  async setFolder(zaloId, folderId, threadId, add) {
    await api.setFolderThread(zaloId, folderId, threadId, add);
    await get().loadFolders();
    reloadActiveListSoon();
  },

  reloadLatest() {
    const open = get().openThread;
    if (!open) return;
    const key = threadKey(open.zaloId, open.threadId);
    api.getMessages(open.zaloId, open.threadId)
      .then(rows => set(s => ({ messages: { ...s.messages, [key]: mergeMessages(s.messages[key] || [], rows) } })))
      .catch(() => {});
  },

  attachLive() {
    detachLive?.();
    detachLive = onSocketEvent((channel, data) => {
      if (channel === 'event:message') onLiveMessage(data?.zaloId, data?.message);
      else if (channel === 'event:reaction' || channel === 'event:undo') {
        const open = get().openThread;
        if (open && (!data?.zaloId || data.zaloId === open.zaloId)) get().reloadLatest();
      }
      else if (channel === 'db:chatFoldersChanged') void get().loadFolders().then(reloadActiveListSoon);
    });
  },
}));

function addPending(open: { zaloId: string; threadId: string }, partial: Pick<Message, 'msg_id' | 'msg_type' | 'content'>): void {
  const key = threadKey(open.zaloId, open.threadId);
  const row: Message = {
    ...partial,
    thread_id: open.threadId,
    owner_zalo_id: open.zaloId,
    timestamp: Date.now(),
    is_sent: 1,
    is_self: 1,
    is_recalled: 0,
    sender_id: open.zaloId,
    sender_name: '',
    pending: true,
  };
  useChatStore.setState(s => ({ messages: { ...s.messages, [key]: [...(s.messages[key] || []), row] } }));
}

function markFailed(open: { zaloId: string; threadId: string }, tempId: string): void {
  const key = threadKey(open.zaloId, open.threadId);
  useChatStore.setState(s => ({
    messages: { ...s.messages, [key]: (s.messages[key] || []).map(m => (m.msg_id === tempId ? { ...m, pending: false, failed: true } : m)) },
  }));
}

function setUnread(zaloId: string, threadId: string, count: number): void {
  useChatStore.setState(s => {
    const lists: Record<string, ListState> = {};
    for (const [k, l] of Object.entries(s.lists)) {
      lists[k] = k.startsWith(`${zaloId}|`)
        ? { ...l, items: l.items.map(c => (c.contact_id === threadId ? { ...c, unread_count: count } : c)) }
        : l;
    }
    return { lists };
  });
}

function reloadActiveListSoon(): void {
  if (listReloadTimer) clearTimeout(listReloadTimer);
  listReloadTimer = setTimeout(() => {
    const active = useChatStore.getState().activeList;
    if (active) void useChatStore.getState().loadList(active.zaloId, active.tab, active.search).catch(() => {});
  }, 400);
}

function markOpenThreadRead(): void {
  if (markReadTimer) clearTimeout(markReadTimer);
  markReadTimer = setTimeout(() => {
    const open = useChatStore.getState().openThread;
    if (!open) return;
    api.markRead(open.zaloId, open.threadId).catch(() => {});
    // Zero the unread badge locally
    useChatStore.setState(s => {
      const lists: Record<string, ListState> = {};
      for (const [k, l] of Object.entries(s.lists)) {
        lists[k] = k.startsWith(`${open.zaloId}|`)
          ? { ...l, items: l.items.map(c => (c.contact_id === open.threadId ? { ...c, unread_count: 0 } : c)) }
          : l;
      }
      return { lists };
    });
  }, 500);
}

function onLiveMessage(zaloId: string, raw: any): void {
  if (!zaloId || !raw) return;
  const row = rowFromLive(zaloId, raw);
  if (!row) return;
  const state = useChatStore.getState();
  const open = state.openThread;
  const isOpen = !!open && open.zaloId === zaloId && open.threadId === row.thread_id;

  if (isOpen) {
    const key = threadKey(zaloId, row.thread_id);
    useChatStore.setState(s => {
      const existing = (s.messages[key] || []).filter(m => !(row.is_self && m.pending));
      return { messages: { ...s.messages, [key]: mergeMessages(existing, [row]) } };
    });
    // The Boss row has the media paths: refresh from REST shortly after
    setTimeout(() => useChatStore.getState().refreshOpenThread(), 1200);
    if (!row.is_self) markOpenThreadRead();
  }

  // Conversation lists: move the conversation to the top with the new preview
  let found = false;
  useChatStore.setState(s => {
    const lists: Record<string, ListState> = {};
    for (const [k, l] of Object.entries(s.lists)) {
      const idx = k.startsWith(`${zaloId}|`) ? l.items.findIndex(c => c.contact_id === row.thread_id) : -1;
      if (idx < 0) { lists[k] = l; continue; }
      found = true;
      const c = l.items[idx];
      const updated: Conversation = {
        ...c,
        last_message: previewText(row),
        last_message_time: row.timestamp,
        unread_count: row.is_self || isOpen ? c.unread_count : (c.unread_count || 0) + 1,
      };
      lists[k] = { ...l, items: [updated, ...l.items.slice(0, idx), ...l.items.slice(idx + 1)] };
    }
    return { lists };
  });
  if (!found) reloadActiveListSoon();
  if (!row.is_self && !(isOpen && AppState.currentState === 'active')) notifyLive(zaloId, row, raw);
}

/** System notification for a message from someone else, unless the conversation or one of its folders is muted. */
function notifyLive(zaloId: string, row: Message, raw: any): void {
  const s = useChatStore.getState();
  const conv = s.findConversation(zaloId, row.thread_id);
  if (Number(conv?.is_muted) === 1) return;
  const mutedFolder = s.folderThreads.some(t => t.owner_zalo_id === zaloId && t.thread_id === row.thread_id
    && Number(s.folders.find(f => f.id === t.folder_id)?.muted) === 1);
  if (mutedFolder) return;
  const group = raw?.type === 1 || (!!conv && isGroup(conv));
  const name = conv?.alias || conv?.display_name || (group ? 'Nhóm' : row.sender_name) || 'Tin nhắn mới';
  const preview = previewText(row);
  void notifyMessage({
    zaloId,
    threadId: row.thread_id,
    name,
    group,
    body: group && row.sender_name ? `${row.sender_name}: ${preview}` : preview,
    timestamp: row.timestamp,
  });
}
