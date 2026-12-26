/**
 * Android notifications: new-message alerts (sound + vibration) and the foreground service that keeps the Boss socket
 * alive while the screen is off or the app is in the background. Web preview: everything is a no-op.
 * Imported by index.js before expo-router so the service runner and background handler exist at startup.
 */
import { Platform } from 'react-native';
import notifee, { AndroidForegroundServiceType, AndroidImportance, AndroidVisibility, EventType, type Event } from 'react-native-notify-kit';

const enabled = Platform.OS === 'android';
const CH_MESSAGES = 'messages';
const CH_SERVICE = 'connection';
const SERVICE_ID = 'connection';
const SMALL_ICON = 'ic_notification';

export interface OpenTarget {
  zaloId: string;
  threadId: string;
  name: string;
  group: boolean;
}

let pending: OpenTarget | null = null;
let opener: ((t: OpenTarget) => void) | null = null;
/** Unread lines per conversation since its last notification was cleared: title shows the count. */
const counts = new Map<string, number>();

function handleEvent({ type, detail }: Event): void {
  if (type !== EventType.PRESS) return;
  const d = detail.notification?.data;
  if (!d?.zaloId || !d?.threadId) return;
  const target: OpenTarget = { zaloId: String(d.zaloId), threadId: String(d.threadId), name: String(d.name || ''), group: d.group === '1' };
  if (opener) opener(target);
  else pending = target;
}

if (enabled) {
  // The service lives as long as this promise is pending; stopConnectionService() ends it. The socket itself is the app's.
  notifee.registerForegroundService(() => new Promise<void>(() => {}));
  notifee.onBackgroundEvent(async (e) => handleEvent(e));
}

let channels: Promise<void> | null = null;
function ensureChannels(): Promise<void> {
  channels ??= (async () => {
    await notifee.createChannel({
      id: CH_MESSAGES,
      name: 'Tin nhắn mới',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: [300, 200, 300, 200],
      lights: true,
      visibility: AndroidVisibility.PRIVATE,
    });
    await notifee.createChannel({ id: CH_SERVICE, name: 'Kết nối nền', importance: AndroidImportance.MIN });
  })();
  return channels;
}

/** Root layout: navigate on a notification tap (also the tap that launched the app). */
export function setNotificationOpener(fn: ((t: OpenTarget) => void) | null): () => void {
  if (!enabled) return () => {};
  opener = fn;
  if (fn && pending) { const t = pending; pending = null; fn(t); }
  void notifee.getInitialNotification().then(init => { if (init) handleEvent({ type: EventType.PRESS, detail: { notification: init.notification } }); });
  return notifee.onForegroundEvent(handleEvent);
}

/** After login / session restore: ask for the notification permission, then keep the socket alive in a foreground service. */
export async function startConnectionService(): Promise<void> {
  if (!enabled) return;
  try {
    await notifee.requestPermission();
    await ensureChannels();
    await notifee.displayNotification({
      id: SERVICE_ID,
      title: 'DepTong đang chạy',
      body: 'Nhận tin nhắn mới cả khi tắt màn hình',
      android: {
        channelId: CH_SERVICE,
        smallIcon: SMALL_ICON,
        asForegroundService: true,
        foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_SPECIAL_USE],
        ongoing: true,
        pressAction: { id: 'default' },
      },
    });
  } catch (e) {
    console.warn('[notify] service', e);
  }
}

export async function stopConnectionService(): Promise<void> {
  if (!enabled) return;
  counts.clear();
  await notifee.stopForegroundService().catch(() => {});
  await notifee.cancelAllNotifications().catch(() => {});
}

/** New message: one notification per conversation, replaced by the next message (sound + vibration each time). */
export async function notifyMessage(m: OpenTarget & { body: string; timestamp: number }): Promise<void> {
  if (!enabled) return;
  const id = `${m.zaloId}|${m.threadId}`;
  const count = (counts.get(id) || 0) + 1;
  counts.set(id, count);
  try {
    await ensureChannels();
    await notifee.displayNotification({
      id,
      title: count > 1 ? `${m.name} (${count} tin mới)` : m.name,
      body: m.body,
      data: { zaloId: m.zaloId, threadId: m.threadId, name: m.name, group: m.group ? '1' : '0' },
      android: {
        channelId: CH_MESSAGES,
        smallIcon: SMALL_ICON,
        timestamp: m.timestamp,
        showTimestamp: true,
        pressAction: { id: 'default', launchActivity: 'default' },
      },
    });
  } catch (e) {
    console.warn('[notify] message', e);
  }
}

/** The conversation was opened: drop its notification and count. */
export function clearThreadNotification(zaloId: string, threadId: string): void {
  if (!enabled) return;
  const id = `${zaloId}|${threadId}`;
  counts.delete(id);
  void notifee.cancelNotification(id).catch(() => {});
}

/** Settings rows: the system screens for the message channel (sound / vibration) and battery optimisation. */
export const notificationSettings = {
  supported: enabled,
  openChannel: () => notifee.openNotificationSettings(CH_MESSAGES),
  batteryOptimized: () => (enabled ? notifee.isBatteryOptimizationEnabled() : Promise.resolve(false)),
  openBattery: () => notifee.openBatteryOptimizationSettings(),
  async openPowerManager(): Promise<boolean> {
    const info = await notifee.getPowerManagerInfo();
    if (!info.activity) return false;
    await notifee.openPowerManagerSettings();
    return true;
  },
};
