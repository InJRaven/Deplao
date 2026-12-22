import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useChatFolderStore } from '@/store/chat/chatFolderStore';

/**
 * Chat folders for the conversation list: reads the app-wide store (src/ui/store/chat/chatFolderStore.ts) and reloads it
 * when `reloadKey` changes (account / workspace switch). The store itself listens for `chat-folders-changed`.
 */
export function useChatFolders(reloadKey: string) {
  const state = useChatFolderStore(useShallow(s => ({
    folders: s.folders, threads: s.threads, index: s.index, members: s.members, reload: s.load,
  })));
  useEffect(() => { void useChatFolderStore.getState().load(); }, [reloadKey]);
  return state;
}
