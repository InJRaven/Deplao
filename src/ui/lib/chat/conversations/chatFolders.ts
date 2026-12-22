/**
 * Chat folders (Telegram-like tabs above the conversation list). Shared: stored in Boss's DB (chat_folders /
 * chat_folder_threads), employees see the same folders with only the conversations of their assigned accounts.
 * A folder holds hand-picked conversations of any account: members are (owner account, thread id) pairs.
 */

export interface ChatFolder {
  id: number;
  name: string;
  emoji: string;
  sort_order: number;
  /** 1 = notifications of its conversations are off. */
  muted?: number;
}

export interface ChatFolderThread {
  folder_id: number;
  owner_zalo_id: string;
  thread_id: string;
}

export const folderMemberKey = (ownerId: string, threadId: string): string => `${ownerId}_${threadId}`;

/** folder id → member keys (owner_thread). */
export function buildFolderIndex(threads: readonly ChatFolderThread[]): Map<number, Set<string>> {
  const index = new Map<number, Set<string>>();
  for (const t of threads) {
    const folderId = Number(t.folder_id);
    let set = index.get(folderId);
    if (!set) { set = new Set(); index.set(folderId, set); }
    set.add(folderMemberKey(String(t.owner_zalo_id), String(t.thread_id)));
  }
  return index;
}

/** Thread ids of one account in one folder. */
export function folderThreadIds(threads: readonly ChatFolderThread[], folderId: number, ownerId: string): string[] {
  return threads
    .filter(t => Number(t.folder_id) === folderId && String(t.owner_zalo_id) === ownerId)
    .map(t => String(t.thread_id));
}

/** What to add / remove so `current` becomes `next`. */
export function diffIds(current: readonly string[], next: readonly string[]): { add: string[]; remove: string[] } {
  const cur = new Set(current);
  const nxt = new Set(next);
  return { add: [...nxt].filter(id => !cur.has(id)), remove: [...cur].filter(id => !nxt.has(id)) };
}
