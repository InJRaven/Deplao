import React, { useEffect } from 'react';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useSessionStore } from '../store/session';
import { UiHost, confirm } from '../components/ui';
import * as storage from '../lib/storage';
import { notificationSettings, setNotificationOpener } from '../lib/notify';

/** Once per install: phones that kill background apps (Xiaomi, Oppo…) stop notifications unless battery optimisation is off. */
async function batteryHintOnce(): Promise<void> {
  if (await storage.getItem('battery_hint')) return;
  if (!(await notificationSettings.batteryOptimized())) return;
  await storage.setItem('battery_hint', '1');
  confirm('Tắt tối ưu pin cho DepTong để vẫn nhận thông báo khi tắt màn hình?', 'Mở cài đặt pin', () => {
    void notificationSettings.openBattery();
  }, false);
}

export default function RootLayout() {
  const status = useSessionStore(s => s.status);
  useEffect(() => { void useSessionStore.getState().restore(); }, []);
  useEffect(() => {
    if (status !== 'ready') return;
    void batteryHintOnce().catch(() => {});
    return setNotificationOpener(t => {
      router.push({ pathname: '/chat/[threadId]', params: { threadId: t.threadId, zaloId: t.zaloId, name: t.name, avatar: '', group: t.group ? '1' : '0' } });
    });
  }, [status]);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }} />
      <UiHost />
    </SafeAreaProvider>
  );
}
