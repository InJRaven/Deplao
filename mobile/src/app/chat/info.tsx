import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useChatStore } from '../../store/chat';
import { useMetaStore } from '../../store/meta';
import { useSessionStore } from '../../store/session';
import * as api from '../../api/boss';
import { Avatar, Icon, IconButton, RemoteImage, TopBar, colors, goBack, showToast, type IconName } from '../../components/ui';
import { folderSheet, labelSheet } from '../../components/conversationActions';
import { fileInfo, formatTime, imageUrl } from '../../lib/messages';
import type { Conversation, Message } from '../../types';

const NO_LABELS: number[] = [];

function Action({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable style={styles.action} onPress={onPress}>
      <View style={[styles.actionIcon, active && { backgroundColor: colors.primary }]}>
        <Icon name={icon} size={20} color={active ? '#fff' : colors.text} />
      </View>
      <Text style={styles.actionLabel} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

export default function ChatInfo() {
  const { threadId, zaloId, name, avatar, group } = useLocalSearchParams<{ threadId: string; zaloId: string; name?: string; avatar?: string; group?: string }>();
  const isGroupThread = group === '1';
  const ready = useSessionStore(s => s.status === 'ready');
  const pinned = useMetaStore(s => s.pinned.includes(threadId));
  const labels = useMetaStore(s => s.labels);
  const myLabels = useMetaStore(s => s.threadLabels[threadId]) || NO_LABELS;
  const folders = useChatStore(s => s.folders);
  const folderThreads = useChatStore(s => s.folderThreads);
  const [media, setMedia] = useState<Message[]>([]);
  const [files, setFiles] = useState<Message[]>([]);
  const [notes, setNotes] = useState<api.Note[]>([]);
  const [noteText, setNoteText] = useState('');

  const conv: Conversation = useChatStore.getState().findConversation(zaloId, threadId) || {
    contact_id: threadId, owner_zalo_id: zaloId, display_name: name || threadId, avatar_url: avatar || '',
    last_message: '', last_message_time: 0, unread_count: 0, contact_type: isGroupThread ? 'group' : 'user',
  };

  const loadNotes = useCallback(() => { api.getNotes(zaloId, threadId).then(setNotes).catch(() => {}); }, [zaloId, threadId]);

  useEffect(() => {
    if (!ready) return;
    void useMetaStore.getState().load(zaloId);
    api.getMediaMessages(zaloId, threadId, 30).then(setMedia).catch(() => {});
    api.getFileMessages(zaloId, threadId, 20).then(setFiles).catch(() => {});
    loadNotes();
  }, [ready, zaloId, threadId, loadNotes]);

  const addNote = () => {
    const body = noteText.trim();
    if (!body) return;
    api.saveNote(zaloId, threadId, body, isGroupThread)
      .then(() => { setNoteText(''); loadNotes(); showToast('Đã lưu ghi chú'); })
      .catch(e => showToast(e?.message || 'Lưu ghi chú thất bại', true));
  };

  const inFolders = folders.filter(f => folderThreads.some(t => t.folder_id === f.id && t.thread_id === threadId && t.owner_zalo_id === zaloId));
  const tagRows = myLabels.map(id => labels.find(l => l.id === id)).filter(Boolean);

  return (
    <View style={{ flex: 1, backgroundColor: colors.screen }}>
      <TopBar>
        <IconButton name="arrow-back" onPress={goBack} />
        <Text style={styles.title}>Tuỳ chọn</Text>
      </TopBar>
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={styles.head}>
          <Avatar uri={avatar} name={name || threadId} size={80} />
          <Text style={styles.name}>{name || threadId}</Text>
          {isGroupThread && <Text style={styles.sub}>Nhóm</Text>}
          <View style={styles.actions}>
            <Action icon="pin-outline" label={pinned ? 'Bỏ ghim' : 'Ghim'} active={pinned} onPress={() => { useMetaStore.getState().togglePin(threadId).catch(e => showToast(e?.message || 'Lỗi', true)); }} />
            <Action icon="pricetag-outline" label="Nhãn" active={tagRows.length > 0} onPress={() => labelSheet(conv)} />
            <Action icon="folder-outline" label="Thư mục" active={inFolders.length > 0} onPress={() => folderSheet(conv, zaloId)} />
            <Action icon="mail-unread-outline" label="Chưa đọc" onPress={() => { useChatStore.getState().markUnread(zaloId, threadId).then(() => showToast('Đã đánh dấu chưa đọc')).catch(e => showToast(e?.message || 'Lỗi', true)); }} />
          </View>
          {(tagRows.length > 0 || inFolders.length > 0) && (
            <View style={styles.tags}>
              {tagRows.map(l => (
                <View key={l!.id} style={[styles.tag, { backgroundColor: l!.color || colors.primary }]}>
                  <Text style={[styles.tagText, { color: l!.text_color || '#fff' }]}>{l!.emoji ? `${l!.emoji} ` : ''}{l!.name}</Text>
                </View>
              ))}
              {inFolders.map(f => (
                <View key={`f${f.id}`} style={[styles.tag, { backgroundColor: colors.screen }]}>
                  <Text style={styles.tagText}>{f.emoji || '📁'} {f.name}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <Text style={styles.section}>Ghi chú</Text>
        <View style={styles.card}>
          {notes.map(n => (
            <View key={n.id} style={styles.note}>
              <Text style={styles.noteText}>{n.content}</Text>
              {!!(n.updated_at || n.created_at) && <Text style={styles.noteTime}>{formatTime(Number(n.updated_at || n.created_at))}</Text>}
            </View>
          ))}
          <View style={styles.noteInputRow}>
            <TextInput style={styles.noteInput} placeholder="Thêm ghi chú…" value={noteText} onChangeText={setNoteText} multiline />
            <IconButton name="add-circle" color={noteText.trim() ? colors.primary : colors.border} size={30} onPress={addNote} />
          </View>
        </View>

        <Text style={styles.section}>Ảnh, video</Text>
        <View style={[styles.card, { padding: 8 }]}>
          {media.length ? (
            <FlatList
              data={media}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={m => String(m.msg_id)}
              renderItem={({ item }) => <RemoteImage uri={imageUrl(item)} style={styles.thumb} />}
              ItemSeparatorComponent={() => <View style={{ width: 6 }} />}
            />
          ) : <Text style={styles.empty}>Chưa có ảnh, video</Text>}
        </View>

        <Text style={styles.section}>File</Text>
        <View style={styles.card}>
          {files.length ? files.map(m => {
            const f = fileInfo(m);
            return (
              <Pressable key={String(m.msg_id)} style={styles.fileRow} onPress={() => { if (f.url && !f.url.includes('/api/')) void Linking.openURL(f.url); }}>
                <Icon name="document-text-outline" size={22} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
                  <Text style={styles.noteTime}>{formatTime(m.timestamp)}{f.size ? ` · ${(f.size / 1024 / 1024).toFixed(2)} MB` : ''}</Text>
                </View>
              </Pressable>
            );
          }) : <Text style={styles.empty}>Chưa có file</Text>}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  head: { backgroundColor: '#fff', alignItems: 'center', paddingVertical: 20, gap: 4 },
  name: { fontSize: 19, fontWeight: '700', color: colors.text, marginTop: 8, paddingHorizontal: 16, textAlign: 'center' },
  sub: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch', marginTop: 16, paddingHorizontal: 8 },
  action: { alignItems: 'center', width: 76, gap: 6 },
  actionIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.screen, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 12, color: colors.text, textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 12, paddingHorizontal: 16 },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 12, fontWeight: '600', color: colors.text },
  section: { fontSize: 13, color: colors.muted, fontWeight: '600', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  card: { backgroundColor: '#fff' },
  note: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  noteText: { fontSize: 15, color: colors.text },
  noteTime: { fontSize: 12, color: colors.muted, marginTop: 2 },
  noteInputRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingVertical: 6 },
  noteInput: { flex: 1, fontSize: 15, paddingVertical: 8, maxHeight: 120 },
  thumb: { width: 96, height: 96, borderRadius: 8 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  fileName: { fontSize: 15, color: colors.text },
  empty: { color: colors.muted, padding: 16, fontSize: 14 },
});
