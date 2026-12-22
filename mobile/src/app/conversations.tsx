import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSessionStore } from '../store/session';
import { useChatStore, type ListTab } from '../store/chat';
import { Avatar, colors } from '../components/ui';
import { formatTime, messageText } from '../lib/messages';
import { isGroup, type Conversation } from '../types';

export default function Conversations() {
  const status = useSessionStore(s => s.status);
  const accounts = useSessionStore(s => s.accounts);
  const activeAccountId = useSessionStore(s => s.activeAccountId);
  const connected = useSessionStore(s => s.connected);
  const folders = useChatStore(s => s.folders);
  const [tab, setTab] = useState<ListTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const list = useChatStore(s => s.lists[`${activeAccountId}|${tab}|${search}`]);

  useEffect(() => {
    if (status === 'loggedOut') router.replace('/login');
  }, [status]);

  // Search after the user stops typing
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback((more = false) => {
    if (!activeAccountId) return;
    useChatStore.getState().loadList(activeAccountId, tab, search, more)
      .then(() => setError(''))
      .catch(e => setError(e?.message || 'Lỗi tải danh sách'));
  }, [activeAccountId, tab, search]);

  useEffect(() => { load(false); }, [load]);

  const tabs = useMemo(() => [
    { key: 'all', label: 'Tất cả' },
    { key: 'unread', label: 'Chưa đọc' },
    ...folders.map(f => ({ key: `folder:${f.id}`, label: `${f.emoji ? `${f.emoji} ` : ''}${f.name}${Number(f.muted) === 1 ? ' 🔕' : ''}` })),
  ], [folders]);

  const account = accounts.find(a => a.zalo_id === activeAccountId);

  const chooseAccount = () => {
    if (accounts.length < 2) return;
    Alert.alert('Chọn tài khoản Zalo', undefined, [
      ...accounts.map(a => ({ text: a.full_name || a.zalo_id, onPress: () => useSessionStore.getState().setActiveAccount(a.zalo_id) })),
      { text: 'Huỷ', style: 'cancel' as const },
    ]);
  };

  const confirmLogout = () => {
    Alert.alert('Đăng xuất?', 'Bạn sẽ cần nhập lại mật khẩu.', [
      { text: 'Huỷ', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: () => { void useSessionStore.getState().logout(); } },
    ]);
  };

  const renderItem = ({ item }: { item: Conversation }) => {
    const name = item.alias || item.display_name || item.contact_id;
    return (
      <Pressable
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: '#F3F4F6' }]}
        onPress={() => router.push({ pathname: '/chat/[threadId]', params: { threadId: item.contact_id, zaloId: activeAccountId, name } })}
      >
        <Avatar uri={item.avatar_url} name={name} />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={[styles.name, item.unread_count > 0 && styles.bold]} numberOfLines={1}>
              {isGroup(item) ? '👥 ' : ''}{name}
            </Text>
            <Text style={styles.time}>{item.last_message_time ? formatTime(item.last_message_time) : ''}</Text>
          </View>
          <View style={styles.rowTop}>
            <Text style={[styles.preview, item.unread_count > 0 && styles.previewUnread]} numberOfLines={1}>
              {messageText(item.last_message) || item.last_message}
            </Text>
            {item.unread_count > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText}>{item.unread_count > 99 ? '99+' : item.unread_count}</Text></View>
            )}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.header}>
        <Pressable style={{ flex: 1 }} onPress={chooseAccount}>
          <Text style={styles.headerTitle} numberOfLines={1}>{account?.full_name || 'Deplao'}{accounts.length > 1 ? ' ▾' : ''}</Text>
          <Text style={[styles.headerSub, { color: connected ? '#16A34A' : colors.muted }]}>{connected ? '● Đã kết nối' : '○ Đang kết nối…'}</Text>
        </Pressable>
        <Pressable onPress={confirmLogout} hitSlop={10}><Text style={{ color: colors.muted }}>Đăng xuất</Text></Pressable>
      </View>

      <TextInput style={styles.search} placeholder="Tìm kiếm" value={searchInput} onChangeText={setSearchInput} autoCorrect={false} />

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {tabs.map(t => (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, tab === t.key && styles.tabActive]}>
              <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      <FlatList
        data={list?.items || []}
        keyExtractor={c => c.contact_id}
        renderItem={renderItem}
        onEndReached={() => load(true)}
        onEndReachedThreshold={0.5}
        refreshing={false}
        onRefresh={() => load(false)}
        ListEmptyComponent={list?.loading ? undefined : <Text style={styles.empty}>Không có hội thoại</Text>}
        ListFooterComponent={list?.loading ? <ActivityIndicator style={{ margin: 16 }} color={colors.primary} /> : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 2 },
  search: { margin: 12, marginBottom: 6, backgroundColor: '#F3F4F6', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15 },
  tabs: { paddingHorizontal: 10, paddingVertical: 6, gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F3F4F6' },
  tabActive: { backgroundColor: colors.primary },
  tabText: { fontSize: 14, color: '#374151' },
  tabTextActive: { color: '#fff', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  rowBody: { flex: 1, minWidth: 0 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16 },
  bold: { fontWeight: '700' },
  time: { fontSize: 12, color: colors.muted },
  preview: { flex: 1, fontSize: 14, color: colors.muted, marginTop: 2 },
  previewUnread: { color: '#111827', fontWeight: '600' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  error: { color: colors.danger, paddingHorizontal: 16, paddingVertical: 6 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40 },
});
