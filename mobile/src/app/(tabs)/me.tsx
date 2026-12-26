import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { useSessionStore } from '../../store/session';
import { connectSocket, disconnectSocket } from '../../api/socket';
import { notificationSettings } from '../../lib/notify';
import { Avatar, Icon, TopBar, colors, confirm, showToast, type IconName } from '../../components/ui';

function Row({ icon, label, value, onPress, danger, right }: { icon: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }) {
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && onPress && { backgroundColor: colors.screen }]} onPress={onPress} disabled={!onPress}>
      <Icon name={icon} size={22} color={danger ? colors.danger : colors.primary} />
      <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
      {!!value && <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>}
      {right}
      {onPress && !right && <Icon name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>
  );
}

export default function Me() {
  const displayName = useSessionStore(s => s.displayName);
  const username = useSessionStore(s => s.username);
  const bossUrl = useSessionStore(s => s.bossUrl);
  const accounts = useSessionStore(s => s.accounts);
  const activeId = useSessionStore(s => s.activeAccountId);
  const connected = useSessionStore(s => s.connected);

  const reconnect = () => {
    disconnectSocket();
    connectSocket();
    void useSessionStore.getState().reloadBoot();
    showToast('Đang kết nối lại…');
  };

  const clearCache = async () => {
    await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {});
    showToast('Đã xoá bộ nhớ đệm ảnh');
  };

  const openBattery = async () => {
    // Xiaomi / Oppo / Huawei have their own "autostart / background" screen besides Android's battery optimisation
    if (await notificationSettings.openPowerManager().catch(() => false)) return;
    await notificationSettings.openBattery();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.screen }}>
      <TopBar><Text style={styles.title}>Cá nhân</Text></TopBar>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.profile}>
          <Avatar name={displayName || username} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{displayName || username}</Text>
            <Text style={styles.profileSub}>@{username} · Nhân viên</Text>
            <Text style={[styles.profileSub, { color: connected ? colors.success : '#D97706' }]}>
              {connected ? '● Đã kết nối máy chủ' : '○ Đang kết nối…'}
            </Text>
          </View>
        </View>

        <Text style={styles.section}>Tài khoản Zalo được giao</Text>
        <View style={styles.card}>
          {accounts.map(a => (
            <Pressable key={a.zalo_id} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.screen }]} onPress={() => useSessionStore.getState().setActiveAccount(a.zalo_id)}>
              <Avatar uri={a.avatar_url} name={a.full_name} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel} numberOfLines={1}>{a.full_name || a.zalo_id}</Text>
                <Text style={styles.small}>{a.listener_active === 0 ? 'Mất kết nối Zalo' : 'Đang hoạt động'}</Text>
              </View>
              {a.zalo_id === activeId && <Icon name="checkmark-circle" size={22} color={colors.primary} />}
            </Pressable>
          ))}
          {!accounts.length && <Text style={[styles.small, { padding: 16 }]}>Chưa được giao tài khoản nào</Text>}
        </View>

        <Text style={styles.section}>Tiện ích</Text>
        <View style={styles.card}>
          <Row icon="flash-outline" label="Tin nhắn nhanh" onPress={() => router.push('/quick-messages')} />
        </View>

        <Text style={styles.section}>Cài đặt</Text>
        <View style={styles.card}>
          {notificationSettings.supported && (
            <>
              <Row icon="notifications-outline" label="Âm thanh và rung thông báo" onPress={() => { void notificationSettings.openChannel(); }} />
              <Row icon="battery-charging-outline" label="Chạy nền (tắt tối ưu pin)" onPress={() => { void openBattery().catch(() => {}); }} />
            </>
          )}
          <Row icon="refresh-outline" label="Kết nối lại" onPress={reconnect} />
          <Row icon="images-outline" label="Xoá bộ nhớ đệm ảnh" onPress={() => { void clearCache(); }} />
          <Row icon="server-outline" label="Máy chủ" value={bossUrl.replace(/^https?:\/\//, '')} />
          <Row icon="information-circle-outline" label="Phiên bản" value={Constants.expoConfig?.version || '1.0.0'} />
        </View>

        <View style={[styles.card, { marginTop: 16 }]}>
          <Row icon="log-out-outline" label="Đăng xuất" danger onPress={() => confirm('Đăng xuất khỏi DepTong? Bạn sẽ cần nhập lại mật khẩu.', 'Đăng xuất', () => { void useSessionStore.getState().logout(); })} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: '#fff', fontSize: 18, fontWeight: '700', paddingVertical: 6 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', padding: 16 },
  profileName: { fontSize: 19, fontWeight: '700', color: colors.text },
  profileSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  section: { fontSize: 13, color: colors.muted, fontWeight: '600', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  card: { backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  rowValue: { fontSize: 14, color: colors.muted, maxWidth: 190 },
  small: { fontSize: 12, color: colors.muted },
});
