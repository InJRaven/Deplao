/**
 * Chat folder picker of the workflow settings ("Chọn đối tượng nhận tin" → source "Hội thoại trong thư mục").
 * Folders come from the app-wide chat folder store (shared through Boss); the value is the folder id as a string.
 */
import React from 'react';
import { Select } from '@/components/ui';
import { useChatFolderStore } from '@/store/chat/chatFolderStore';
import { tr } from '../../../../shared/i18n';

export function FolderPickerField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const folders = useChatFolderStore(s => s.folders);
  React.useEffect(() => { void useChatFolderStore.getState().load(); }, []);
  const current = String(value ?? '');
  return (
    <Select controlSize="sm" value={current} onChange={e => onChange(e.target.value)}>
      <option value="">{folders.length ? tr('— Chọn thư mục —') : tr('Chưa có thư mục nào (tạo ở danh sách hội thoại)')}</option>
      {folders.map(f => (
        <option key={f.id} value={String(f.id)}>{`${f.emoji ? `${f.emoji} ` : ''}${f.name}`}</option>
      ))}
      {current && !folders.some(f => String(f.id) === current) && <option value={current}>{tr('Thư mục #{{id}} (đã xoá?)', { id: current })}</option>}
    </Select>
  );
}
