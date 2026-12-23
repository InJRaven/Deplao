import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSessionStore } from '../../store/session';
import { getFriends, type Friend } from '../../api/boss';
import { Avatar, Icon, TopBar, colors } from '../../components/ui';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export default function Contacts() {
  const zaloId = useSessionStore(s => s.activeAccountId);
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!zaloId) return;
    let alive = true;
    getFriends(zaloId)
      .then(list => { if (alive) setFriends([...list].sort((a, b) => fold(a.displayName || '').localeCompare(fold(b.displayName || '')))); })
      .catch(e => { if (alive) { setFriends([]); setError(e?.message || 'Lỗi tải danh bạ'); } });
    return () => { alive = false; };
  }, [zaloId]);

  const q = fold(query.trim());
  const rows = useMemo(() => (friends || []).filter(f => !q || fold(f.displayName || '').includes(q) || (f.phoneNumber || '').includes(q)), [friends, q]);

  const openFriend = (f: Friend) => {
    router.push({ pathname: '/chat/[threadId]', params: { threadId: f.userId, zaloId, name: f.displayName || f.userId, avatar: f.avatar || '', group: '0' } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar>
        <View style={styles.searchBox}>
          <Icon name="search" size={18} color="rgba(255,255,255,0.85)" />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm bạn bè, số điện thoại"
            placeholderTextColor="rgba(255,255,255,0.75)"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
        </View>
      </TopBar>

      <Text style={styles.count}>Bạn bè{friends ? ` (${friends.length})` : ''}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}

      {friends === null ? <ActivityIndicator style={{ marginTop: 30 }} color={colors.primary} /> : (
        <FlatList
          data={rows}
          keyExtractor={f => f.userId}
          initialNumToRender={20}
          renderItem={({ item }) => (
            <Pressable style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.screen }]} onPress={() => openFriend(item)}>
              <Avatar uri={item.avatar} name={item.displayName} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{item.displayName || item.userId}</Text>
                {!!item.phoneNumber && <Text style={styles.sub}>{item.phoneNumber}</Text>}
              </View>
              <Icon name="chatbubble-outline" size={20} color={colors.primary} />
            </Pressable>
          )}
          ListEmptyComponent={<Text style={styles.empty}>Không có bạn bè</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 10, paddingHorizontal: 10, height: 38 },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 0 },
  count: { fontSize: 14, fontWeight: '700', color: colors.text, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  name: { fontSize: 16, color: colors.text },
  sub: { fontSize: 13, color: colors.muted, marginTop: 1 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40 },
  error: { color: colors.danger, paddingHorizontal: 16, paddingVertical: 6 },
});
