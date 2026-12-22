/**
 * chatFolderStore - chat folders (Telegram-like tabs), shared through Boss.
 *
 * App-wide (not only the conversation list) because notifications read it too: a conversation in a muted folder makes
 * no sound / popup / taskbar badge. Loaded through DataAccessor (Boss: IPC, employee: REST); reloaded on the
 * `chat-folders-changed` window event (useZaloEvents re-emits db:chatFoldersChanged) and when App's account list changes.
 */
import { create } from 'zustand';
import DataAccessor from '@/lib/data/DataAccessor';
import { buildFolderIndex, folderMemberKey, type ChatFolder, type ChatFolderThread } from '@/lib/chat/conversations/chatFolders';

interface ChatFolderState {
  folders: ChatFolder[];
  threads: ChatFolderThread[];
  /** folder id → member keys (owner_thread). */
  index: Map<number, Set<string>>;
  /** Members of every folder. */
  members: Set<string>;
  /** Members of the muted folders. */
  mutedMembers: Set<string>;
  load: () => Promise<void>;
  isInFolder: (zaloId: string, threadId: string) => boolean;
  isFolderMuted: (zaloId: string, threadId: string) => boolean;
}

let inflight: Promise<void> | null = null;

export const useChatFolderStore = create<ChatFolderState>((set, get) => ({
  folders: [],
  threads: [],
  index: new Map(),
  members: new Set(),
  mutedMembers: new Set(),
  load: () => {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const res = await DataAccessor.getChatFolders().catch(() => null);
        if (!res?.success) return; // read error: keep what we have
        const folders: ChatFolder[] = res.folders || [];
        const threads: ChatFolderThread[] = res.threads || [];
        const index = buildFolderIndex(threads);
        const members = new Set<string>();
        for (const set of index.values()) for (const key of set) members.add(key);
        const mutedMembers = new Set<string>();
        for (const f of folders) if (Number(f.muted) === 1) for (const key of index.get(f.id) || []) mutedMembers.add(key);
        set({ folders, threads, index, members, mutedMembers });
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  },
  isInFolder: (zaloId, threadId) => get().members.has(folderMemberKey(zaloId, threadId)),
  isFolderMuted: (zaloId, threadId) => get().mutedMembers.has(folderMemberKey(zaloId, threadId)),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('chat-folders-changed', () => { void useChatFolderStore.getState().load(); });
}
