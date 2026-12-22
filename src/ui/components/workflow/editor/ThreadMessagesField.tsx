/**
 * "Nội dung riêng theo hội thoại" of a send node: conversation → its own message. Recipients not in the list get the node's
 * shared message. Value: { [threadId]: message } (WorkflowEngineService reads cfg.perThreadMessages).
 */
import React from 'react';
import { createPortal } from 'react-dom';
import DataAccessor from '@/lib/data/DataAccessor';
import { useAccountStore } from '@/store/accounts/accountStore';
import { Button, Textarea } from '@/components/ui';
import { PlusIcon, TrashIcon } from '@/components/common/icons';
import { ContactPickerModal, resolvePickerAccounts } from './ContactPicker';
import { tr } from '../../../../shared/i18n';

type MessageMap = Record<string, string>;

function toMap(value: unknown): MessageMap {
  let v: unknown = value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return {}; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: MessageMap = {};
  for (const [k, text] of Object.entries(v as Record<string, unknown>)) if (k) out[k] = String(text ?? '');
  return out;
}

export function ThreadMessagesField({ value, onChange, channel, preferredAccountIds }: {
  value: unknown;
  onChange: (v: MessageMap) => void;
  channel?: string;
  preferredAccountIds?: string[];
}) {
  const map = toMap(value);
  const ids = Object.keys(map);
  const accounts = useAccountStore(s => s.accounts);
  const candidates = React.useMemo(
    () => resolvePickerAccounts(accounts, { channel, preferredAccountIds }).list,
    [accounts, channel, preferredAccountIds],
  );
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = React.useState(false);

  // Names of the listed conversations (looked up in the candidate accounts)
  const missingKey = ids.filter(id => !names[id]).join(',');
  const candidateKey = candidates.map(a => a.zalo_id).join(',');
  React.useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    (async () => {
      const found: Record<string, string> = {};
      let remaining = missingKey.split(',');
      for (const account of candidates) {
        const res = await DataAccessor.searchContactsForPicker({ zaloId: account.zalo_id, ids: remaining }).catch(() => null);
        for (const item of res?.items || []) found[item.id] = item.name;
        remaining = remaining.filter(id => !found[id]);
        if (!remaining.length) break;
      }
      if (!cancelled && Object.keys(found).length) setNames(prev => ({ ...prev, ...found }));
    })();
    return () => { cancelled = true; };
  }, [missingKey, candidateKey]);

  const setText = (id: string, text: string) => onChange({ ...map, [id]: text });
  const remove = (id: string) => { const next = { ...map }; delete next[id]; onChange(next); };

  return (
    <div className="space-y-2">
      {ids.length === 0 && (
        <p className="text-xs wf-muted">{tr('Chưa có. Mọi hội thoại nhận nội dung chung ở trên.')}</p>
      )}
      {ids.map(id => (
        <div key={id} className="rounded-lg border border-[color:var(--wf-panel-border)] p-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex-1 min-w-0 truncate text-xs font-semibold wf-text" title={id}>{names[id] || id}</span>
            <button type="button" className="wf-icon-btn" title={tr('Xoá nội dung riêng')} onClick={() => remove(id)}>
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          </div>
          <Textarea rows={3} value={map[id]} onChange={e => setText(id, e.target.value)}
            placeholder={tr('Nội dung riêng cho hội thoại này (dùng {{ }} như nội dung chung)')} />
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => setPickerOpen(true)}>
        <PlusIcon className="w-3.5 h-3.5" /> {tr('Thêm nội dung riêng cho 1 hội thoại')}
      </Button>
      {pickerOpen && createPortal(
        <ContactPickerModal
          open
          onClose={() => setPickerOpen(false)}
          contactType="all"
          contactMode="single"
          channel={channel}
          preferredAccountIds={preferredAccountIds}
          value={[]}
          onChange={picked => {
            const id = picked[0];
            if (id && !(id in map)) onChange({ ...map, [id]: '' });
          }}
          knownItems={{}}
        />,
        document.body,
      )}
    </div>
  );
}
