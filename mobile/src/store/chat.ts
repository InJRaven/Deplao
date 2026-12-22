/**
 * Conversation lists, open conversation messages, chat folders, and live updates from the Boss socket.
 */
import { create } from 'zustand';
import * as api from '../api/boss';
import { onSocketEvent } from '../api/socket';
import type { BootData } from '../api/boss';
import type { ChatFolder, ChatFolderThread, Conversation, Message } from '../types';
import { isGroup } from '../types';
import { previewText, rowFromLive } from '../lib/messages';

/** 'all' | 'unread' | `folder:<id>` */
export type ListTab = string;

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

  clear: () => void;
  applyBoot: (boot: BootData) => void;
  loadFolders: () => Promise<void>;
  loadList: (zaloId: string, tab: ListTab, search: string, more?: boolean) => Promise<void>;
  findConversation: (zaloId: string, threadId: string) => Conversation | undefined;
  openConversation: (zaloId: string, threadId: string) => Promise<void>;
  closeConversation: () => void;
  loadOlder: () => Promise<void>;
  refreshOpenThread: () => void;
  sendText: (text: string) => Promise<void>;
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
    const folderId = tab.startsWith('folder:') ? Number(tab.slice(7)) : undefined;
    try {
      const { items, hasMore } = await api.getConversations({
        zaloId,
        limit: PAGE,
        offset: more ? prev?.items.length || 0 : 0,
        search: search || undefined,
        unreadOnly: tab === 'unread',
        folderId,
        // Chats in a folder only show in their folder tab, or while searching (same as the desktop 26.12.4)
        excludeFolderThreads: folderId === undefined && !search,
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

  async openConversation(zaloId, threadId) {
    set({ openThread: { zaloId, threadId } });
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

  async sendText(text) {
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
        type: conv && isGroup(conv) ? 1 : 0,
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
        type: conv && isGroup(conv) ? 1 : 0,
      });
      setTimeout(() => get().refreshOpenThread(), 1500);
    } catch (e) {
      markFailed(open, tempId);
      throw e;
    }
  },

  attachLive() {
    detachLive?.();
    detachLive = onSocketEvent((channel, data) => {
      if (channel === 'event:message') onLiveMessage(data?.zaloId, data?.message);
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
}
