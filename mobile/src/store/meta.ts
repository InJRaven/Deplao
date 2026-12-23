/**
 * Per-account data around the conversations: labels and their threads, pinned conversations, quick messages.
 */
import { create } from 'zustand';
import * as api from '../api/boss';
import type { Label, QuickMessage } from '../api/boss';

interface MetaState {
  zaloId: string;
  labels: Label[];
  /** threadId → label ids */
  threadLabels: Record<string, number[]>;
  pinned: string[];
  quickMessages: QuickMessage[];
  load: (zaloId: string) => Promise<void>;
  togglePin: (threadId: string) => Promise<void>;
  toggleLabel: (threadId: string, label: Label, isGroupThread: boolean) => Promise<void>;
}

export const useMetaStore = create<MetaState>((set, get) => ({
  zaloId: '',
  labels: [],
  threadLabels: {},
  pinned: [],
  quickMessages: [],

  async load(zaloId) {
    if (!zaloId) return;
    if (get().zaloId !== zaloId) set({ zaloId, labels: [], threadLabels: {}, pinned: [], quickMessages: [] });
    const [labels, links, pinned, quickMessages] = await Promise.all([
      api.getLabels(zaloId).catch(() => []),
      api.getLabelThreads(zaloId).catch(() => []),
      api.getPinned(zaloId).catch(() => []),
      api.getQuickMessages(zaloId).catch(() => []),
    ]);
    if (get().zaloId !== zaloId) return;
    const threadLabels: Record<string, number[]> = {};
    for (const l of links) (threadLabels[String(l.thread_id)] ||= []).push(Number(l.label_id));
    set({ labels, threadLabels, pinned, quickMessages });
  },

  async togglePin(threadId) {
    const { zaloId, pinned } = get();
    const on = !pinned.includes(threadId);
    set({ pinned: on ? [threadId, ...pinned] : pinned.filter(id => id !== threadId) });
    try {
      await api.setPinned(zaloId, threadId, on);
    } catch (e) {
      set({ pinned });
      throw e;
    }
  },

  async toggleLabel(threadId, label, isGroupThread) {
    const { zaloId, threadLabels } = get();
    const current = threadLabels[threadId] || [];
    const on = !current.includes(label.id);
    set({ threadLabels: { ...threadLabels, [threadId]: on ? [...current, label.id] : current.filter(id => id !== label.id) } });
    try {
      await api.setThreadLabel(zaloId, threadId, label, on, isGroupThread);
    } catch (e) {
      set({ threadLabels });
      throw e;
    }
  },
}));
