import { useCallback, useEffect, useMemo, useState } from 'react';
import DataAccessor from '@/lib/data/DataAccessor';
import { buildFolderIndex, type ChatFolder, type ChatFolderThread } from '@/lib/chat/conversations/chatFolders';

/**
 * Chat folders of the conversation list: loaded through DataAccessor (Boss: IPC, employee: REST), reloaded on
 * `chat-folders-changed` (Boss event, relayed to employees) and when `reloadKey` changes (account / workspace switch).
 */
export function useChatFolders(reloadKey: string) {
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [threads, setThreads] = useState<ChatFolderThread[]>([]);

  const reload = useCallback(async () => {
    const res = await DataAccessor.getChatFolders().catch(() => null);
    if (!res?.success) return; // read error: keep what is on screen
    setFolders(res.folders || []);
    setThreads(res.threads || []);
  }, []);

  useEffect(() => { void reload(); }, [reload, reloadKey]);

  useEffect(() => {
    const onChanged = () => { void reload(); };
    window.addEventListener('chat-folders-changed', onChanged);
    return () => window.removeEventListener('chat-folders-changed', onChanged);
  }, [reload]);

  const index = useMemo(() => buildFolderIndex(threads), [threads]);

  return { folders, threads, index, reload };
}
