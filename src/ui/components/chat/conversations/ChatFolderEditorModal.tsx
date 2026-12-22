import React from 'react';
import { createPortal } from 'react-dom';
import DataAccessor from '@/lib/data/DataAccessor';
import { useAccountStore } from '@/store/accounts/accountStore';
import { useAppStore } from '@/store/app/appStore';
import { Button, Checkbox, Input, Dialog, DialogHeader, DialogTitle, DialogBody, DialogFooter, DialogClose } from '@/components/ui';
import { CloseIcon, PlusIcon, TrashIcon } from '@/components/common/icons';
import { ContactPickerModal, type PickerItem } from '@/components/workflow/editor/ContactPicker';
import { showConfirm } from '../../common/ConfirmDialog';
import { diffIds, folderThreadIds, type ChatFolder, type ChatFolderThread } from '@/lib/chat/conversations/chatFolders';
import { tr } from '../../../../shared/i18n';

const accountLabel = (a: { full_name?: string; display_name?: string; username?: string; zalo_id: string }) =>
  a.full_name || a.display_name || a.username || a.zalo_id;

/**
 * Create / edit a chat folder: name, emoji, and the conversations of each account (picked with the contact picker).
 * Saved on Boss (shared); every machine reloads through the `db:chatFoldersChanged` event.
 */
export default function ChatFolderEditorModal({ folder, threads, defaultAccountId, seed, onClose, onSaved }: {
  /** null = new folder. */
  folder: ChatFolder | null;
  threads: ChatFolderThread[];
  defaultAccountId: string;
  /** New folder created from a conversation's menu: starts with that conversation selected. */
  seed?: { zaloId: string; threadId: string } | null;
  onClose: () => void;
  onSaved: (folderId: number | null) => void;
}) {
  const accounts = useAccountStore(s => s.accounts);
  const notify = useAppStore(s => s.showNotification);
  const [name, setName] = React.useState(folder?.name || '');
  const [emoji, setEmoji] = React.useState(folder?.emoji || '📁');
  const [muted, setMuted] = React.useState(Number(folder?.muted) === 1);
  const [accountId, setAccountId] = React.useState(
    accounts.some(a => a.zalo_id === defaultAccountId) ? defaultAccountId : (accounts[0]?.zalo_id || ''));
  // account → selected thread ids (starts from what is saved)
  const initial = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    if (folder) for (const a of accounts) map[a.zalo_id] = folderThreadIds(threads, folder.id, a.zalo_id);
    return map;
  }, [folder, threads, accounts]);
  const [selected, setSelected] = React.useState<Record<string, string[]>>(
    () => (seed && !folder ? { ...initial, [seed.zaloId]: [seed.threadId] } : initial));
  const [known, setKnown] = React.useState<Record<string, PickerItem>>({});
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const ids = selected[accountId] || [];
  const countOf = (id: string) => (selected[id] || []).length;

  // Names of the selected conversations of the shown account
  const missingKey = ids.filter(id => !known[`${accountId}_${id}`]).join(',');
  React.useEffect(() => {
    if (!accountId || !missingKey) return;
    let cancelled = false;
    DataAccessor.searchContactsForPicker({ zaloId: accountId, ids: missingKey.split(',') }).then(res => {
      if (cancelled) return;
      setKnown(prev => {
        const next = { ...prev };
        for (const item of res?.items || []) next[`${accountId}_${item.id}`] = item;
        return next;
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [accountId, missingKey]);

  const dirty = name !== (folder?.name || '') || emoji !== (folder?.emoji || '📁') || muted !== (Number(folder?.muted) === 1)
    || Object.keys(selected).some(id => diffIds(initial[id] || [], selected[id] || []).add.length + diffIds(initial[id] || [], selected[id] || []).remove.length > 0);

  const save = async () => {
    const cleanName = name.trim();
    if (!cleanName) { notify(tr('Nhập tên thư mục'), 'warning'); return; }
    setSaving(true);
    try {
      const res: any = await DataAccessor.saveChatFolder({ folder: { id: folder?.id, name: cleanName, emoji: emoji.trim(), muted } });
      const folderId = Number(res?.id || folder?.id);
      if (!res?.success || !(folderId > 0)) throw new Error(res?.error || tr('Không lưu được thư mục'));
      for (const acc of Object.keys(selected)) {
        const { add, remove } = diffIds(initial[acc] || [], selected[acc] || []);
        if (add.length === 0 && remove.length === 0) continue;
        const r: any = await DataAccessor.updateChatFolderThreads({ folderId, zaloId: acc, add, remove });
        if (!r?.success) throw new Error(r?.error || tr('Không lưu được hội thoại của thư mục'));
      }
      onSaved(folderId);
    } catch (err: any) {
      notify(err?.message || tr('Không lưu được thư mục'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!folder) return;
    const ok = await showConfirm({
      title: tr('Xoá thư mục "{{name}}"?', { name: folder.name }),
      message: tr('Chỉ xoá thư mục, các hội thoại bên trong vẫn giữ nguyên. Mọi máy dùng chung sẽ mất thư mục này.'),
      confirmText: tr('Xoá'), variant: 'danger',
    });
    if (!ok) return;
    const res: any = await DataAccessor.deleteChatFolder({ id: folder.id });
    if (!res?.success) { notify(res?.error || tr('Không xoá được thư mục'), 'error'); return; }
    onSaved(null);
  };

  return (
    <>
      <Dialog open onOpenChange={next => { if (!next) onClose(); }} size="md" dirty={dirty}>
        <DialogHeader>
          <DialogTitle>{folder ? tr('Sửa thư mục') : tr('Thư mục mới')}</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex gap-2">
            <Input value={emoji} onChange={e => setEmoji(e.target.value)} className="!w-14 text-center" maxLength={8} aria-label={tr('Biểu tượng')} />
            <Input value={name} onChange={e => setName(e.target.value)} placeholder={tr('Tên thư mục, vd: Nhóm VIP')} maxLength={60} autoFocus
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} />
          </div>

          <Checkbox
            checked={muted}
            onCheckedChange={setMuted}
            label={tr('Tắt thông báo thư mục này')}
            description={tr('Tin mới trong các hội thoại của thư mục không phát âm thanh, không hiện thông báo, không tính vào số trên thanh tác vụ (áp dụng cho mọi máy).')}
          />

          {accounts.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {accounts.map(a => (
                <button key={a.zalo_id} type="button" onClick={() => setAccountId(a.zalo_id)}
                  className={`h-7 px-2.5 rounded-full text-xs font-medium ${a.zalo_id === accountId ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}>
                  {accountLabel(a)}{countOf(a.zalo_id) > 0 ? ` (${countOf(a.zalo_id)})` : ''}
                </button>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-border">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <span className="text-sm text-muted-foreground">{tr('{{count}} hội thoại', { count: ids.length })}</span>
              <Button size="sm" variant="outline" onClick={() => setPickerOpen(true)} disabled={!accountId}>
                <PlusIcon className="w-3.5 h-3.5" /> {tr('Thêm hội thoại')}
              </Button>
            </div>
            <div className="max-h-72 overflow-y-auto">
              {ids.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-subtle-foreground">{tr('Chưa có hội thoại nào. Bấm "Thêm hội thoại" hoặc chuột phải một hội thoại → Thư mục.')}</p>
              ) : ids.map(id => {
                const item = known[`${accountId}_${id}`];
                return (
                  <div key={id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted">
                    <span className="flex-1 min-w-0 truncate text-sm">{item?.name || id}</span>
                    {item?.type === 'group' && <span className="text-10 text-subtle-foreground">{tr('NHÓM')}</span>}
                    <button type="button" title={tr('Bỏ khỏi thư mục')} className="text-muted-foreground hover:text-destructive"
                      onClick={() => setSelected(prev => ({ ...prev, [accountId]: (prev[accountId] || []).filter(x => x !== id) }))}>
                      <CloseIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          {folder && (
            <Button variant="ghost" className="mr-auto text-destructive" onClick={() => void remove()}>
              <TrashIcon className="w-4 h-4" /> {tr('Xoá thư mục')}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>{tr('Huỷ')}</Button>
          <Button onClick={() => void save()} disabled={saving || !name.trim()}>{saving ? tr('Đang lưu…') : tr('Lưu')}</Button>
        </DialogFooter>
      </Dialog>

      {/* Portaled after the Dialog (same z-index) so it sits on top of it */}
      {pickerOpen && createPortal(<ContactPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        contactType="all"
        contactMode="multi"
        accountId={accountId}
        value={ids}
        onChange={next => setSelected(prev => ({ ...prev, [accountId]: next }))}
        knownItems={Object.fromEntries(ids.map(id => [id, known[`${accountId}_${id}`]]).filter(([, v]) => v)) as Record<string, PickerItem>}
      />, document.body)}
    </>
  );
}
