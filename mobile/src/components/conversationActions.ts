/** Conversation actions shared by the list (long press) and the chat info screen. */
import { router } from 'expo-router';
import { useChatStore } from '../store/chat';
import { useMetaStore } from '../store/meta';
import { showSheet, showToast, type SheetAction } from './ui';
import { isGroup, type Conversation } from '../types';

export function openChat(c: Conversation, zaloId: string) {
  const name = c.alias || c.display_name || c.contact_id;
  router.push({ pathname: '/chat/[threadId]', params: { threadId: c.contact_id, zaloId, name, avatar: c.avatar_url || '', group: isGroup(c) ? '1' : '0' } });
}

/** Long-press menu of a conversation (also used by the chat info screen). */
export function conversationActions(c: Conversation, zaloId: string): SheetAction[] {
  const meta = useMetaStore.getState();
  const chat = useChatStore.getState();
  const pinned = meta.pinned.includes(c.contact_id);
  const fail = (e: any) => showToast(e?.message || 'Không thực hiện được', true);
  return [
    { label: pinned ? 'Bỏ ghim hội thoại' : 'Ghim hội thoại', icon: 'pin-outline', onPress: () => meta.togglePin(c.contact_id).catch(fail) },
    c.unread_count > 0
      ? { label: 'Đánh dấu đã đọc', icon: 'checkmark-done-outline', onPress: () => chat.markRead(zaloId, c.contact_id).catch(fail) }
      : { label: 'Đánh dấu chưa đọc', icon: 'mail-unread-outline', onPress: () => chat.markUnread(zaloId, c.contact_id).catch(fail) },
    { label: 'Gắn nhãn…', icon: 'pricetag-outline', onPress: () => setTimeout(() => labelSheet(c), 250) },
    { label: 'Thư mục…', icon: 'folder-outline', onPress: () => setTimeout(() => folderSheet(c, zaloId), 250) },
  ];
}

export function labelSheet(c: Conversation) {
  const meta = useMetaStore.getState();
  const current = meta.threadLabels[c.contact_id] || [];
  if (!meta.labels.length) { showToast('Chưa có nhãn nào'); return; }
  showSheet({
    title: 'Gắn nhãn',
    actions: meta.labels.map(l => ({
      label: `${l.emoji ? `${l.emoji} ` : ''}${l.name}`,
      checked: current.includes(l.id),
      onPress: () => meta.toggleLabel(c.contact_id, l, isGroup(c)).catch(e => showToast(e?.message || 'Lỗi gắn nhãn', true)),
    })),
  });
}

export function folderSheet(c: Conversation, zaloId: string) {
  const chat = useChatStore.getState();
  const inFolder = (id: number) => chat.folderThreads.some(t => t.folder_id === id && t.thread_id === c.contact_id && t.owner_zalo_id === zaloId);
  if (!chat.folders.length) { showToast('Chưa có thư mục nào'); return; }
  showSheet({
    title: 'Thêm vào / bỏ khỏi thư mục',
    actions: chat.folders.map(f => ({
      label: `${f.emoji ? `${f.emoji} ` : '📁 '}${f.name}`,
      checked: inFolder(f.id),
      onPress: () => chat.setFolder(zaloId, f.id, c.contact_id, !inFolder(f.id))
        .then(() => showToast(inFolder(f.id) ? `Đã thêm vào ${f.name}` : `Đã bỏ khỏi ${f.name}`))
        .catch(e => showToast(e?.message || 'Lỗi thư mục', true)),
    })),
  });
}
