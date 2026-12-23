import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSessionStore } from '../../store/session';
import { MAIN_FILTER, encodeFilter, useChatStore, type ListFilter } from '../../store/chat';
import { useMetaStore } from '../../store/meta';
import { Avatar, Badge, Icon, IconButton, TopBar, colors, showSheet, showToast } from '../../components/ui';
import { conversationActions, openChat } from '../../components/conversationActions';
import { formatTime, messageText } from '../../lib/messages';
import { isGroup, type Conversation } from '../../types';

export default function Chats() {
  const status = useSessionStore(s => s.status);
  const accounts = useSessionStore(s => s.accounts);
  const zaloId = useSessionStore(s => s.activeAccountId);
  const connected = useSessionStore(s => s.connected);
  const folders = useChatStore(s => s.folders);
  const labels = useMetaStore(s => s.labels);
  const threadLabels = useMetaStore(s => s.threadLabels);
  const pinned = useMetaStore(s => s.pinned);
  const [filter, setFilter] = useState<ListFilter>(MAIN_FILTER);
  const tab = encodeFilter(filter);
  const isMain = tab === encodeFilter(MAIN_FILTER);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const list = useChatStore(s => s.lists[`${zaloId}|${tab}|${search}`]);

  useEffect(() => {
    if (status === 'loggedOut') router.replace('/login');
  }, [status]);

  useEffect(() => { void useMetaStore.getState().load(zaloId); }, [zaloId]);

  // Search after the user stops typing
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback((more = false) => {
    if (!zaloId) return;
    useChatStore.getState().loadList(zaloId, tab, search, more)
      .then(() => setError(''))
      .catch(e => setError(e?.message || 'Lỗi tải danh sách'));
  }, [zaloId, tab, search]);

  useEffect(() => { load(false); }, [load]);

  const labelById = useMemo(() => new Map(labels.map(l => [l.id, l])), [labels]);
  const activeLabel = filter.labelId ? labelById.get(filter.labelId) : undefined;
  const update = (patch: Partial<ListFilter>) => setFilter(f => ({ ...f, ...patch }));
  const toggleBase = (base: ListFilter['base']) => update({ base: filter.base === base ? 'all' : base });
  const toggleKind = (kind: ListFilter['kind']) => update({ kind: filter.kind === kind ? 'all' : kind });

  const chips: { key: string; label: string; active: boolean; onPress: () => void }[] = [
    { key: 'user', label: 'Cá nhân', active: filter.kind === 'user', onPress: () => toggleKind('user') },
    { key: 'all', label: 'Tất cả', active: isMain, onPress: () => setFilter(MAIN_FILTER) },
    { key: 'group', label: 'Nhóm', active: filter.kind === 'group', onPress: () => toggleKind('group') },
    { key: 'unread', label: 'Chưa đọc', active: filter.base === 'unread', onPress: () => toggleBase('unread') },
    { key: 'unreplied', label: 'Chưa trả lời', active: filter.base === 'unreplied', onPress: () => toggleBase('unreplied') },
    { key: 'others', label: 'Khác', active: filter.base === 'others', onPress: () => toggleBase('others') },
  ];
  const folderChips = folders.map(f => ({
    key: `folder:${f.id}`,
    label: `${f.emoji || '📁'} ${f.name}${Number(f.muted) === 1 ? ' 🔕' : ''}`,
    active: filter.folderId === f.id,
    onPress: () => update({ folderId: filter.folderId === f.id ? undefined : f.id }),
  }));

  // Pinned conversations first (only in the main list, like Zalo)
  const items = useMemo(() => {
    const rows = list?.items || [];
    if (!isMain || search || !pinned.length) return rows;
    const set = new Set(pinned);
    return [...rows.filter(c => set.has(c.contact_id)), ...rows.filter(c => !set.has(c.contact_id))];
  }, [list, isMain, search, pinned]);

  const account = accounts.find(a => a.zalo_id === zaloId);

  const chooseAccount = () => {
    showSheet({
      title: 'Tài khoản Zalo',
      actions: accounts.map(a => ({
        label: a.full_name || a.zalo_id,
        icon: 'person-circle-outline' as const,
        checked: a.zalo_id === zaloId,
        onPress: () => useSessionStore.getState().setActiveAccount(a.zalo_id),
      })),
    });
  };

  const chooseLabel = () => {
    if (!labels.length) { showToast('Chưa có nhãn nào'); return; }
    showSheet({
      title: 'Lọc theo nhãn',
      actions: [
        ...(activeLabel ? [{ label: 'Bỏ lọc nhãn', icon: 'close-circle-outline' as const, onPress: () => update({ labelId: undefined }) }] : []),
        ...labels.map(l => ({ label: `${l.emoji ? `${l.emoji} ` : ''}${l.name}`, checked: activeLabel?.id === l.id, onPress: () => update({ labelId: l.id }) })),
      ],
    });
  };

  const DAY_PRESETS: [number, string][] = [[1, 'Hôm nay'], [3, '3 ngày qua'], [7, '7 ngày qua'], [30, '30 ngày qua']];
  const dayLabel = DAY_PRESETS.find(([d]) => d === filter.days)?.[1];
  const chooseDays = () => {
    showSheet({
      title: 'Tin nhắn cuối trong khoảng',
      actions: [
        ...(filter.days ? [{ label: 'Bỏ lọc thời gian', icon: 'close-circle-outline' as const, onPress: () => update({ days: undefined }) }] : []),
        ...DAY_PRESETS.map(([d, label]) => ({ label, icon: 'calendar-outline' as const, checked: filter.days === d, onPress: () => update({ days: d }) })),
      ],
    });
  };

  const renderItem = ({ item }: { item: Conversation }) => {
    const name = item.alias || item.display_name || item.contact_id;
    const unread = item.unread_count > 0;
    const isPinned = pinned.includes(item.contact_id);
    const tags = (threadLabels[item.contact_id] || []).map(id => labelById.get(id)).filter(Boolean);
    return (
      <Pressable
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.screen }]}
        onPress={() => openChat(item, zaloId)}
        onLongPress={() => showSheet({ title: name, actions: conversationActions(item, zaloId) })}
        delayLongPress={350}
      >
        <View>
          <Avatar uri={item.avatar_url} name={name} size={52} />
          {isGroup(item) && <View style={styles.groupDot}><Icon name="people" size={11} color="#fff" /></View>}
        </View>
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={[styles.name, unread && styles.bold]} numberOfLines={1}>{name}</Text>
            {isPinned && <Icon name="pin" size={14} color={colors.muted} />}
            <Text style={[styles.time, unread && { color: colors.text }]}>{item.last_message_time ? formatTime(item.last_message_time) : ''}</Text>
          </View>
          <View style={styles.rowTop}>
            <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
              {messageText(item.last_message) || item.last_message}
            </Text>
            <Badge count={item.unread_count} />
          </View>
          {tags.length > 0 && (
            <View style={styles.tags}>
              {tags.slice(0, 3).map(l => (
                <View key={l!.id} style={[styles.tag, { backgroundColor: l!.color || colors.primary }]}>
                  <Text style={[styles.tagText, { color: l!.text_color || '#fff' }]} numberOfLines={1}>{l!.emoji ? `${l!.emoji} ` : ''}{l!.name}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar>
        <View style={styles.searchBox}>
          <Icon name="search" size={18} color="rgba(255,255,255,0.85)" />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm kiếm"
            placeholderTextColor="rgba(255,255,255,0.75)"
            value={searchInput}
            onChangeText={setSearchInput}
            autoCorrect={false}
          />
          {!!searchInput && <IconButton name="close-circle" size={18} color="rgba(255,255,255,0.85)" onPress={() => setSearchInput('')} />}
        </View>
        <Pressable onPress={chooseAccount} hitSlop={8}>
          <Avatar uri={account?.avatar_url} name={account?.full_name || 'Z'} size={34} ring />
          <View style={[styles.connDot, { backgroundColor: connected ? colors.success : '#F59E0B' }]} />
        </Pressable>
      </TopBar>

      <View style={styles.chipBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map(t => (
            <Pressable key={t.key} onPress={t.onPress} style={[styles.chip, t.active && styles.chipActive]}>
              <Text style={[styles.chipText, t.active && styles.chipTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={chooseLabel} style={[styles.chip, !!activeLabel && styles.chipActive]}>
            <Icon name="pricetag-outline" size={14} color={activeLabel ? '#fff' : colors.text} />
            <Text style={[styles.chipText, !!activeLabel && styles.chipTextActive]}> {activeLabel ? activeLabel.name : 'Nhãn'} ▾</Text>
          </Pressable>
          <Pressable onPress={chooseDays} style={[styles.chip, !!dayLabel && styles.chipActive]}>
            <Icon name="calendar-outline" size={14} color={dayLabel ? '#fff' : colors.text} />
            <Text style={[styles.chipText, !!dayLabel && styles.chipTextActive]}> {dayLabel || 'Thời gian'} ▾</Text>
          </Pressable>
          {folderChips.map(t => (
            <Pressable key={t.key} onPress={t.onPress} style={[styles.chip, t.active && styles.chipActive]}>
              <Text style={[styles.chipText, t.active && styles.chipTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {!isMain && (
        <View style={styles.activeBar}>
          <Text style={styles.activeText} numberOfLines={1}>
            Đang lọc: {[...chips.filter(c => c.active && c.key !== 'all').map(c => c.label), activeLabel?.name, dayLabel, ...folderChips.filter(c => c.active).map(c => c.label)].filter(Boolean).join(' + ')}
          </Text>
          <Pressable hitSlop={8} onPress={() => setFilter(MAIN_FILTER)}><Text style={styles.clear}>Bỏ lọc</Text></Pressable>
        </View>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      <FlatList
        data={items}
        keyExtractor={c => c.contact_id}
        renderItem={renderItem}
        onEndReached={() => load(true)}
        onEndReachedThreshold={0.5}
        refreshing={false}
        onRefresh={() => { load(false); void useMetaStore.getState().load(zaloId); }}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={list?.loading ? undefined : (
          <View style={styles.empty}>
            <Icon name="chatbubbles-outline" size={48} color={colors.border} />
            <Text style={{ color: colors.muted, marginTop: 8 }}>Không có hội thoại</Text>
          </View>
        )}
        ListFooterComponent={list?.loading ? <ActivityIndicator style={{ margin: 16 }} color={colors.primary} /> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 10, paddingHorizontal: 10, height: 38 },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 0 },
  connDot: { position: 'absolute', right: -1, bottom: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.primary },
  chipBar: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  chips: { paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.screen },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 12 },
  groupDot: { position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flex: 1, fontSize: 16, color: colors.text },
  bold: { fontWeight: '700' },
  time: { fontSize: 12, color: colors.muted },
  preview: { flex: 1, fontSize: 14, color: colors.muted },
  previewUnread: { color: colors.text, fontWeight: '600' },
  tags: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  tag: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, maxWidth: 140 },
  tagText: { fontSize: 11, fontWeight: '600' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 78 },
  activeBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#EEF4FF' },
  activeText: { flex: 1, fontSize: 13, color: colors.primary },
  clear: { fontSize: 13, color: colors.danger, fontWeight: '600' },
  error: { color: colors.danger, paddingHorizontal: 16, paddingVertical: 6 },
  empty: { alignItems: 'center', marginTop: 60 },
});
