import React from 'react';
import type { ChatFolder } from '@/lib/chat/conversations/chatFolders';
import { PlusIcon } from '@/components/common/icons';
import { tr } from '../../../../shared/i18n';

/**
 * Row of chat folder tabs under the main tabs (Telegram-like). One click = the list shows only that folder;
 * clicking the open folder again closes it. Right click a folder = edit it.
 */
export default function ChatFolderTabs({ folders, activeId, unreadByFolder, onSelect, onEdit, onCreate }: {
  folders: ChatFolder[];
  activeId: number | null;
  /** Conversations with unread messages per folder (among the loaded ones). */
  unreadByFolder: Map<number, number>;
  onSelect: (id: number | null) => void;
  onEdit: (folder: ChatFolder) => void;
  onCreate: () => void;
}) {
  if (folders.length === 0) return null;
  return (
    <div className="flex items-center gap-1 px-2 py-1.5 border-b border-border overflow-x-auto scrollbar-thin" role="tablist">
      {folders.map(folder => {
        const active = folder.id === activeId;
        const unread = unreadByFolder.get(folder.id) || 0;
        return (
          <button
            key={folder.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(active ? null : folder.id)}
            onContextMenu={e => { e.preventDefault(); onEdit(folder); }}
            title={tr('Chuột phải để sửa thư mục')}
            className={`flex-shrink-0 h-7 px-2.5 rounded-full text-xs font-medium flex items-center gap-1 transition-colors ${active
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:text-foreground hover:bg-accent'}`}
          >
            {folder.emoji && <span>{folder.emoji}</span>}
            <span className="max-w-[9rem] truncate">{folder.name}</span>
            {Number(folder.muted) === 1 && <span title={tr('Đã tắt thông báo')}>🔕</span>}
            {unread > 0 && (
              <span className={`ml-0.5 rounded-full px-1.5 min-w-4 text-center text-9 ${active ? 'bg-primary-foreground/25' : Number(folder.muted) === 1 ? 'bg-accent text-muted-foreground' : 'bg-blue-600 text-white'}`}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
        );
      })}
      <button type="button" onClick={onCreate} title={tr('Thư mục mới')}
        className="flex-shrink-0 h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted">
        <PlusIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
