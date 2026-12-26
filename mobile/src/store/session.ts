/**
 * Login session: Boss address + employee credentials (encrypted with expo-secure-store), JWT token, assigned Zalo accounts.
 */
import { create } from 'zustand';
import * as storage from '../lib/storage';
import { login as apiLogin, getBoot } from '../api/boss';
import { setSession, setReloginHandler } from '../api/client';
import { connectSocket, disconnectSocket, resetSocketPosition, setSocketCallbacks } from '../api/socket';
import type { Account } from '../types';
import { startConnectionService, stopConnectionService } from '../lib/notify';
import { useChatStore } from './chat';

export const DEFAULT_BOSS_URL = 'https://deplao.viethapremium.site';

const KEY = { boss: 'deplao_boss', user: 'deplao_user', pass: 'deplao_pass', token: 'deplao_token', name: 'deplao_name' } as const;

type Status = 'loading' | 'loggedOut' | 'ready';

interface SessionState {
  status: Status;
  bossUrl: string;
  username: string;
  displayName: string;
  accounts: Account[];
  activeAccountId: string;
  connected: boolean;
  restore: () => Promise<void>;
  login: (bossUrl: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setActiveAccount: (zaloId: string) => void;
  reloadBoot: () => Promise<void>;
}

async function silentRelogin(): Promise<string | null> {
  const [boss, user, pass] = await Promise.all([KEY.boss, KEY.user, KEY.pass].map(k => storage.getItem(k)));
  if (!boss || !user || !pass) return null;
  try {
    const res = await apiLogin(boss, user, pass);
    setSession({ bossUrl: boss, token: res.token });
    await storage.setItem(KEY.token, res.token);
    return res.token;
  } catch {
    return null;
  }
}

export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'loading',
  bossUrl: DEFAULT_BOSS_URL,
  username: '',
  displayName: '',
  accounts: [],
  activeAccountId: '',
  connected: false,

  async restore() {
    const [boss, user, token, name] = await Promise.all([KEY.boss, KEY.user, KEY.token, KEY.name].map(k => storage.getItem(k)));
    if (!boss || !user || !token) {
      set({ status: 'loggedOut', bossUrl: boss || DEFAULT_BOSS_URL, username: user || '' });
      return;
    }
    setSession({ bossUrl: boss, token });
    set({ bossUrl: boss, username: user, displayName: name || '' });
    try {
      await get().reloadBoot(); // a 401 here re-logs in silently (client.ts)
      startLive();
      set({ status: 'ready' });
    } catch {
      set({ status: 'loggedOut' });
    }
  },

  async login(bossUrl, username, password) {
    const url = bossUrl.trim().replace(/\/+$/, '');
    const res = await apiLogin(url, username.trim(), password);
    await storage.setItem(KEY.boss, url);
    await storage.setItem(KEY.user, username.trim());
    await storage.setItem(KEY.pass, password);
    await storage.setItem(KEY.token, res.token);
    await storage.setItem(KEY.name, res.employee?.display_name || '');
    setSession({ bossUrl: url, token: res.token });
    resetSocketPosition();
    set({ bossUrl: url, username: username.trim(), displayName: res.employee?.display_name || '' });
    await get().reloadBoot();
    startLive();
    set({ status: 'ready' });
  },

  async logout() {
    disconnectSocket();
    void stopConnectionService();
    resetSocketPosition();
    await Promise.all([KEY.pass, KEY.token].map(k => storage.removeItem(k)));
    setSession({ bossUrl: get().bossUrl, token: '' });
    useChatStore.getState().clear();
    set({ status: 'loggedOut', accounts: [], activeAccountId: '' });
  },

  setActiveAccount(zaloId) {
    set({ activeAccountId: zaloId });
  },

  async reloadBoot() {
    const boot = await getBoot();
    const accounts = boot.accounts || [];
    const current = get().activeAccountId;
    set({
      accounts,
      activeAccountId: accounts.some(a => a.zalo_id === current) ? current : (accounts[0]?.zalo_id || ''),
    });
    useChatStore.getState().applyBoot(boot);
    void useChatStore.getState().loadFolders();
  },
}));

function startLive(): void {
  setReloginHandler(silentRelogin);
  setSocketCallbacks({
    status: (connected) => useSessionStore.setState({ connected }),
    resync: () => { void useSessionStore.getState().reloadBoot(); useChatStore.getState().refreshOpenThread(); },
    authError: async () => { if (await silentRelogin()) connectSocket(); },
  });
  useChatStore.getState().attachLive();
  connectSocket();
  void startConnectionService();
}
