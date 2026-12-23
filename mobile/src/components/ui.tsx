import React, { useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { router } from 'expo-router';
import { authHeaders } from '../api/client';
import { needsAuth } from '../lib/messages';

export const colors = {
  primary: '#0068FF',
  primaryDark: '#0052CC',
  bg: '#FFFFFF',
  screen: '#F2F4F7',
  text: '#111827',
  muted: '#6B7280',
  border: '#E5E7EB',
  bubbleSelf: '#DCEBFF',
  bubbleOther: '#FFFFFF',
  chatBg: '#E2E9F1',
  danger: '#DC2626',
  success: '#16A34A',
};

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

/** Image that sends the login header when the file is on the Boss. */
export function RemoteImage({ uri, style, contentFit = 'cover' }: { uri: string; style: any; contentFit?: 'cover' | 'contain' }) {
  if (!uri) return <View style={[style, { backgroundColor: colors.border }]} />;
  const source = needsAuth(uri) ? { uri, headers: authHeaders() } : { uri };
  return <Image source={source} style={style} contentFit={contentFit} cachePolicy="disk" transition={100} />;
}

const AVATAR_COLORS = ['#0068FF', '#F59E0B', '#10B981', '#8B5CF6', '#EF4444', '#06B6D4', '#EC4899'];

export function Avatar({ uri, name, size = 48, ring }: { uri?: string; name: string; size?: number; ring?: boolean }) {
  const style = { width: size, height: size, borderRadius: size / 2, ...(ring ? { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)' } : {}) };
  if (uri) return <RemoteImage uri={uri} style={style} />;
  const label = (name || '?').trim();
  const letter = label.charAt(0).toUpperCase();
  const bg = AVATAR_COLORS[[...label].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return (
    <View style={[style, styles.fallback, { backgroundColor: bg }]}>
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: size * 0.4 }}>{letter}</Text>
    </View>
  );
}

/** Back, or to the conversation list when the screen was opened directly. */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/chats');
}

/** Blue top bar (Zalo style). */
export function TopBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>{children}</View>;
}

export function IconButton({ name, onPress, color = '#fff', size = 24 }: { name: IconName; onPress: () => void; color?: string; size?: number }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}>
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

export function Badge({ count, muted }: { count: number; muted?: boolean }) {
  if (!count) return null;
  return (
    <View style={[styles.badge, muted && { backgroundColor: '#9CA3AF' }]}>
      <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

// ── Action sheet + toast (work on Android and in the web preview, where Alert has no buttons) ──

export interface SheetAction {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  checked?: boolean;
  onPress: () => void;
}

interface Sheet {
  title?: string;
  header?: React.ReactNode;
  actions: SheetAction[];
}

interface UiState {
  sheet: Sheet | null;
  toast: { text: string; error?: boolean; id: number } | null;
}

const useUi = create<UiState>(() => ({ sheet: null, toast: null }));

export function showSheet(sheet: Sheet): void {
  useUi.setState({ sheet });
}

export function hideSheet(): void {
  useUi.setState({ sheet: null });
}

export function showToast(text: string, error = false): void {
  useUi.setState({ toast: { text, error, id: Date.now() } });
}

/** Yes / no question through the action sheet. */
export function confirm(title: string, okLabel: string, onOk: () => void, destructive = true): void {
  showSheet({ title, actions: [{ label: okLabel, destructive, onPress: onOk }] });
}

export function UiHost() {
  const sheet = useUi(s => s.sheet);
  const toast = useUi(s => s.toast);
  const insets = useSafeAreaInsets();
  const close = () => useUi.setState({ sheet: null });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useUi.setState(s => (s.toast?.id === toast.id ? { toast: null } : s)), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]} onPress={() => {}}>
            <View style={styles.grabber} />
            {sheet?.header}
            {!!sheet?.title && <Text style={styles.sheetTitle} numberOfLines={2}>{sheet.title}</Text>}
            <ScrollView style={{ maxHeight: 460 }}>
              {sheet?.actions.map((a, i) => (
                <Pressable
                  key={`${a.label}-${i}`}
                  style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.screen }]}
                  onPress={() => { close(); a.onPress(); }}
                >
                  {!!a.icon && <Icon name={a.icon} size={22} color={a.destructive ? colors.danger : colors.muted} />}
                  <Text style={[styles.sheetText, a.destructive && { color: colors.danger }]} numberOfLines={1}>{a.label}</Text>
                  {a.checked && <Icon name="checkmark" size={20} color={colors.primary} />}
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.sheetCancel} onPress={close}><Text style={styles.sheetCancelText}>Đóng</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      {!!toast && (
        <View pointerEvents="none" style={[styles.toast, { bottom: insets.bottom + 90 }, toast.error && { backgroundColor: colors.danger }]}>
          <Text style={styles.toastText} numberOfLines={3}>{toast.text}</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  topBar: { backgroundColor: colors.primary, paddingHorizontal: 12, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 6 },
  sheetTitle: { fontSize: 14, color: colors.muted, textAlign: 'center', paddingHorizontal: 20, paddingVertical: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  sheetText: { flex: 1, fontSize: 16, color: colors.text },
  sheetCancel: { marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingVertical: 14, alignItems: 'center' },
  sheetCancelText: { fontSize: 16, color: colors.primary, fontWeight: '600' },
  toast: { position: 'absolute', left: 24, right: 24, alignItems: 'center', backgroundColor: 'rgba(17,24,39,0.92)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  toastText: { color: '#fff', fontSize: 14, textAlign: 'center' },
});
