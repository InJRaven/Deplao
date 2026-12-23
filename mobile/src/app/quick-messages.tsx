import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSessionStore } from '../store/session';
import { useMetaStore } from '../store/meta';
import { IconButton, TopBar, colors, goBack, showToast } from '../components/ui';

export default function QuickMessages() {
  const zaloId = useSessionStore(s => s.activeAccountId);
  const items = useMetaStore(s => s.quickMessages);
  const [q, setQ] = useState('');
  useEffect(() => { void useMetaStore.getState().load(zaloId); }, [zaloId]);
  const rows = useMemo(() => items.filter(m => !q || `${m.keyword} ${m.title}`.toLowerCase().includes(q.toLowerCase())), [items, q]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar>
        <IconButton name="arrow-back" onPress={goBack} />
        <Text style={styles.title}>Tin nhắn nhanh</Text>
      </TopBar>
      <TextInput style={styles.search} placeholder="Tìm theo từ khoá" value={q} onChangeText={setQ} />
      <Text style={styles.hint}>Trong khung chat, gõ “/” + từ khoá để chèn nhanh. Bấm vào một mục để sao chép.</Text>
      <FlatList
        data={rows}
        keyExtractor={m => String(m.id)}
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.screen }]}
            onPress={() => { void Clipboard.setStringAsync(item.title).then(() => showToast('Đã sao chép')); }}
          >
            <Text style={styles.keyword}>/{item.keyword}</Text>
            <Text style={styles.body} numberOfLines={3}>{item.title}</Text>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />}
        ListEmptyComponent={<Text style={styles.empty}>Chưa có tin nhắn nhanh</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  search: { margin: 12, marginBottom: 4, backgroundColor: colors.screen, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15 },
  hint: { fontSize: 12, color: colors.muted, paddingHorizontal: 16, paddingVertical: 6 },
  row: { paddingHorizontal: 16, paddingVertical: 12 },
  keyword: { fontSize: 14, fontWeight: '700', color: colors.primary },
  body: { fontSize: 15, color: colors.text, marginTop: 2 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40 },
});
