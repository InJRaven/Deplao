import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatStore } from '../../store/chat';
import { useMetaStore } from '../../store/meta';
import { useSessionStore } from '../../store/session';
import { Avatar, Icon, IconButton, RemoteImage, TopBar, colors, confirm, goBack, hideSheet, showSheet, showToast } from '../../components/ui';
import { fileInfo, formatClock, imageUrl, messageKind, messageText, previewText } from '../../lib/messages';
import { splitRichText } from '../../lib/richText';
import { getGroupMembers, type GroupMember } from '../../api/boss';
import type { Message } from '../../types';

/** Sent by this account (also from the phone / another device, where is_self can be 0). */
const isMine = (m: Message) => !!(m.is_self || m.is_sent || (m.sender_id && m.sender_id === m.owner_zalo_id));

const REACTIONS: [string, string][] = [['👍', 'LIKE'], ['❤️', 'HEART'], ['😆', 'HAHA'], ['😮', 'WOW'], ['😭', 'CRY'], ['😡', 'ANGRY']];

const copy = (value: string) => { void Clipboard.setStringAsync(value).then(() => showToast(`Đã sao chép: ${value.length > 40 ? `${value.slice(0, 37)}…` : value}`)); };

function dayLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Hôm nay';
  if (same(d, yesterday)) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export default function Chat() {
  const { threadId, zaloId, name, avatar, group } = useLocalSearchParams<{ threadId: string; zaloId: string; name?: string; avatar?: string; group?: string }>();
  const isGroupThread = group === '1';
  const key = `${zaloId}|${threadId}`;
  const messages = useChatStore(s => s.messages[key]);
  const quickMessages = useMetaStore(s => s.quickMessages);
  const connected = useSessionStore(s => s.connected);
  const ready = useSessionStore(s => s.status === 'ready');
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [viewer, setViewer] = useState('');
  const [members, setMembers] = useState<Record<string, GroupMember>>({});

  useEffect(() => {
    if (!isGroupThread || !ready) return;
    getGroupMembers(zaloId, threadId)
      .then(list => setMembers(Object.fromEntries(list.map(x => [String(x.member_id), x]))))
      .catch(() => {});
  }, [ready, zaloId, threadId, isGroupThread]);

  // Opened directly (reload, notification): wait for the saved login to be restored
  useEffect(() => {
    if (!ready) return;
    useChatStore.getState().openConversation(zaloId, threadId, isGroupThread)
      .then(() => setError(''))
      .catch(e => setError(e?.message || 'Lỗi tải tin nhắn'));
    void useMetaStore.getState().load(zaloId);
    return () => useChatStore.getState().closeConversation();
  }, [ready, zaloId, threadId, isGroupThread]);

  // Inverted list: newest first
  const data = useMemo(() => [...(messages || [])].reverse(), [messages]);

  // "/keyword" → quick message suggestions
  const slash = text.startsWith('/') && !text.includes('\n') ? text.slice(1).toLowerCase() : null;
  const suggestions = useMemo(() => (slash === null ? [] : quickMessages.filter(q => q.keyword.toLowerCase().includes(slash)).slice(0, 6)), [slash, quickMessages]);

  const send = () => {
    const body = text;
    if (!body.trim()) return;
    const quote = replyTo;
    setText('');
    setReplyTo(null);
    useChatStore.getState().sendText(body, quote).catch(e => showToast(`Gửi thất bại: ${e?.message || ''}`, true));
  };

  const sendFile = (uri: string, fileName: string, kind: 'image' | 'file') => {
    useChatStore.getState().sendFile(uri, fileName, kind).catch(e => showToast(`Gửi thất bại: ${e?.message || ''}`, true));
  };

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: true, selectionLimit: 10 });
    if (res.canceled) return;
    for (const a of res.assets) sendFile(a.uri, a.fileName || `image_${Date.now()}.jpg`, 'image');
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { showToast('Chưa cho phép dùng camera', true); return; }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (res.canceled || !res.assets[0]) return;
    sendFile(res.assets[0].uri, res.assets[0].fileName || `photo_${Date.now()}.jpg`, 'image');
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    sendFile(res.assets[0].uri, res.assets[0].name, 'file');
  };

  const attach = () => {
    showSheet({
      title: 'Gửi kèm',
      actions: [
        { label: 'Ảnh từ thư viện', icon: 'images-outline', onPress: () => { void pickImage(); } },
        ...(Platform.OS === 'web' ? [] : [{ label: 'Chụp ảnh', icon: 'camera-outline' as const, onPress: () => { void takePhoto(); } }]),
        { label: 'File', icon: 'document-attach-outline', onPress: () => { void pickFile(); } },
        { label: 'Tin nhắn nhanh', icon: 'flash-outline', onPress: () => setText('/') },
      ],
    });
  };

  const messageMenu = (m: Message) => {
    if (m.pending || m.is_recalled) return;
    const mine = isMine(m);
    const plain = messageText(m.content);
    const fail = (e: any) => showToast(e?.message || 'Không thực hiện được', true);
    showSheet({
      header: (
        <View style={styles.reactBar}>
          {REACTIONS.map(([emoji, type]) => (
            <Pressable key={type} hitSlop={4} onPress={() => { hideSheet(); useChatStore.getState().react(m, emoji, type).catch(fail); }}>
              <Text style={styles.reactEmoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ),
      actions: [
        { label: 'Trả lời', icon: 'arrow-undo-outline', onPress: () => setReplyTo(m) },
        ...(plain ? [{ label: 'Sao chép', icon: 'copy-outline' as const, onPress: () => copy(plain) }] : []),
        ...(mine ? [{ label: 'Thu hồi', icon: 'refresh-circle-outline' as const, destructive: true, onPress: () => confirm('Thu hồi tin nhắn này với mọi người?', 'Thu hồi', () => { useChatStore.getState().undo(m).catch(fail); }) }] : []),
      ],
    });
  };

  const openInfo = () => router.push({ pathname: '/chat/info', params: { threadId, zaloId, name: name || '', avatar: avatar || '', group: group || '0' } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.chatBg }}>
      <TopBar>
        <IconButton name="arrow-back" onPress={goBack} />
        <Pressable style={styles.headerMain} onPress={openInfo}>
          <Avatar uri={avatar} name={name || threadId} size={36} ring />
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{name || threadId}</Text>
            <Text style={styles.subtitle} numberOfLines={1}>{!connected ? 'Đang kết nối…' : isGroupThread ? 'Nhóm' : 'Bấm để xem thông tin'}</Text>
          </View>
        </Pressable>
        <IconButton name="list" onPress={openInfo} />
      </TopBar>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {!messages && !error ? (
          <View style={{ flex: 1 }}><ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} /></View>
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={m => String(m.msg_id)}
            renderItem={({ item, index }) => {
              const older = data[index + 1];
              const newer = data[index - 1];
              const newDay = !older || new Date(older.timestamp).toDateString() !== new Date(item.timestamp).toDateString();
              const firstOfRun = !older || older.sender_id !== item.sender_id || newDay;
              const lastOfRun = !newer || newer.sender_id !== item.sender_id;
              return (
                <View>
                  {newDay && <Text style={styles.day}>{dayLabel(item.timestamp)}</Text>}
                  <Bubble
                    m={item}
                    inGroup={isGroupThread}
                    showName={isGroupThread && firstOfRun}
                    showAvatar={lastOfRun}
                    member={members[String(item.sender_id)]}
                    showTime={lastOfRun}
                    onLongPress={() => messageMenu(item)}
                    onImage={setViewer}
                  />
                </View>
              );
            }}
            onEndReached={() => { void useChatStore.getState().loadOlder(); }}
            onEndReachedThreshold={0.3}
            contentContainerStyle={{ paddingVertical: 8 }}
            ListFooterComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          />
        )}

        {suggestions.length > 0 && (
          <View style={styles.suggest}>
            {suggestions.map(q => (
              <Pressable key={q.id} style={({ pressed }) => [styles.suggestRow, pressed && { backgroundColor: colors.screen }]} onPress={() => setText(q.title)}>
                <Text style={styles.suggestKey}>/{q.keyword}</Text>
                <Text style={styles.suggestBody} numberOfLines={1}>{q.title}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {replyTo && (
          <View style={styles.replyBar}>
            <View style={styles.replyLine} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyName}>Trả lời {replyTo.is_self || replyTo.is_sent ? 'chính bạn' : replyTo.sender_name}</Text>
              <Text style={styles.replyText} numberOfLines={1}>{previewText(replyTo)}</Text>
            </View>
            <IconButton name="close" color={colors.muted} size={20} onPress={() => setReplyTo(null)} />
          </View>
        )}

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 6) }]}>
          <IconButton name="add-circle-outline" color={colors.primary} size={28} onPress={attach} />
          <TextInput style={styles.input} placeholder="Tin nhắn" value={text} onChangeText={setText} multiline />
          {text.trim()
            ? <IconButton name="send" color={colors.primary} size={24} onPress={send} />
            : <IconButton name="image-outline" color={colors.primary} size={26} onPress={() => { void pickImage(); }} />}
        </View>
      </KeyboardAvoidingView>

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer('')}>
        <View style={styles.viewer}>
          <RemoteImage uri={viewer} style={{ width: '100%', height: '80%' }} contentFit="contain" />
          <View style={[styles.viewerBar, { top: insets.top + 8 }]}>
            <IconButton name="close" size={28} onPress={() => setViewer('')} />
            {!viewer.includes('/api/') && <IconButton name="open-outline" size={24} onPress={() => { void Linking.openURL(viewer); }} />}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function RichText({ text }: { text: string }) {
  const segments = useMemo(() => splitRichText(text), [text]);
  return (
    <Text style={styles.text}>
      {segments.map((s, i) => {
        if (s.type === 'text') return s.text;
        if (s.type === 'link') {
          return (
            <Text key={i} style={styles.link} onPress={() => copy(s.value)} onLongPress={() => { void Linking.openURL(s.href); }}>{s.text}</Text>
          );
        }
        return <Text key={i} style={styles.copyable} onPress={() => copy(s.value)}>{s.text}</Text>;
      })}
    </Text>
  );
}

function Quote({ raw }: { raw: string }) {
  let q: any = null;
  try { q = JSON.parse(raw); } catch { return null; }
  if (!q) return null;
  let body = typeof q.msg === 'string' ? q.msg : '';
  if (!body && q.attach) body = '[Đính kèm]';
  return (
    <View style={styles.quote}>
      <Text style={styles.quoteName} numberOfLines={1}>{q.fromD || 'Trích dẫn'}</Text>
      <Text style={styles.quoteText} numberOfLines={2}>{body}</Text>
    </View>
  );
}

function Reactions({ raw, self }: { raw: string; self: boolean }) {
  let r: any = null;
  try { r = JSON.parse(raw); } catch { return null; }
  const entries = Object.entries<any>(r?.emoji || {}).filter(([, v]) => v?.total > 0);
  if (!entries.length) return null;
  const total = entries.reduce((n, [, v]) => n + v.total, 0);
  return (
    <View style={[styles.reactions, self ? { right: 8 } : { left: 8 }]}>
      <Text style={{ fontSize: 12 }}>{entries.slice(0, 3).map(([e]) => e).join('')}{total > 1 ? ` ${total}` : ''}</Text>
    </View>
  );
}

function Bubble({ m, inGroup, showName, showAvatar, member, showTime, onLongPress, onImage }: {
  m: Message; inGroup: boolean; showName: boolean; showAvatar: boolean; member?: GroupMember; showTime: boolean; onLongPress: () => void; onImage: (uri: string) => void;
}) {
  const self = isMine(m);
  const senderName = m.sender_name || member?.display_name || '';
  const kind = messageKind(m);
  const hasReactions = !!m.reactions && m.reactions.length > 2 && m.reactions.includes('"emoji"');
  let body: React.ReactNode;
  let bare = false;

  if (m.is_recalled) {
    body = <Text style={styles.recalled}>Tin nhắn đã được thu hồi</Text>;
  } else if (kind === 'sticker') {
    bare = true;
    body = <RemoteImage uri={imageUrl(m)} style={styles.sticker} contentFit="contain" />;
  } else if (kind === 'image' || kind === 'video') {
    const caption = messageText(m.content);
    const uri = imageUrl(m);
    body = (
      <View>
        <Pressable onPress={() => onImage(uri)} onLongPress={onLongPress}>
          <RemoteImage uri={uri} style={styles.image} />
          {kind === 'video' && <View style={styles.play}><Icon name="play" size={28} color="#fff" /></View>}
        </Pressable>
        {!!caption && <RichText text={caption} />}
      </View>
    );
  } else if (kind === 'file') {
    const f = fileInfo(m);
    body = (
      <Pressable style={styles.file} onPress={() => { if (f.url && !f.url.includes('/api/')) void Linking.openURL(f.url); }} onLongPress={onLongPress}>
        <View style={styles.fileIcon}><Icon name="document-text" size={24} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.text} numberOfLines={2}>{f.name}</Text>
          {!!f.size && <Text style={styles.meta}>{(f.size / 1024 / 1024).toFixed(2)} MB</Text>}
        </View>
      </Pressable>
    );
  } else if (kind === 'voice') {
    body = <Text style={styles.text}>🎤 Tin nhắn thoại</Text>;
  } else {
    body = <RichText text={messageText(m.content) || '[Tin nhắn]'} />;
  }

  return (
    <View style={[styles.bubbleRow, self && { justifyContent: 'flex-end' }, hasReactions && { marginBottom: 12 }]}>
      {inGroup && !self && (
        <View style={styles.sideAvatar}>{showAvatar && <Avatar uri={member?.avatar} name={senderName || '?'} size={28} />}</View>
      )}
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={300}
        style={[styles.bubble, bare ? styles.bare : self ? styles.bubbleSelf : styles.bubbleOther, m.failed && { borderColor: colors.danger, borderWidth: 1 }]}
      >
        {showName && !self && !!senderName && <Text style={styles.sender}>{senderName}</Text>}
        {!!m.quote_data && !m.is_recalled && <Quote raw={m.quote_data} />}
        {body}
        {(showTime || m.pending || m.failed) && (
          <Text style={styles.meta}>
            {formatClock(m.timestamp)}{m.pending ? ' · Đang gửi…' : ''}{m.failed ? ' · Gửi lỗi' : ''}
          </Text>
        )}
        {hasReactions && <Reactions raw={m.reactions!} self={self} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  headerMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: '#fff', fontSize: 16, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  day: { alignSelf: 'center', marginVertical: 10, fontSize: 12, color: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 10, marginVertical: 2 },
  sideAvatar: { width: 28, marginRight: 6 },
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleSelf: { backgroundColor: colors.bubbleSelf },
  bubbleOther: { backgroundColor: colors.bubbleOther },
  bare: { backgroundColor: 'transparent', paddingHorizontal: 0 },
  sender: { fontSize: 12, color: '#B45309', fontWeight: '600', marginBottom: 2 },
  text: { fontSize: 15, color: colors.text, lineHeight: 21 },
  link: { color: colors.primary, textDecorationLine: 'underline' },
  copyable: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  meta: { fontSize: 11, color: colors.muted, marginTop: 3, alignSelf: 'flex-end' },
  recalled: { fontSize: 14, color: colors.muted, fontStyle: 'italic' },
  image: { width: 220, height: 220, borderRadius: 10 },
  play: { position: 'absolute', top: 85, left: 85, width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  sticker: { width: 120, height: 120 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 },
  fileIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 8, marginBottom: 6, backgroundColor: 'rgba(0,104,255,0.06)', borderRadius: 4, paddingVertical: 3 },
  quoteName: { fontSize: 12, fontWeight: '700', color: colors.text },
  quoteText: { fontSize: 13, color: colors.muted },
  reactions: { position: 'absolute', bottom: -12, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  reactBar: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  reactEmoji: { fontSize: 30 },
  suggest: { backgroundColor: '#fff', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, maxHeight: 260 },
  suggestRow: { paddingHorizontal: 14, paddingVertical: 9 },
  suggestKey: { fontSize: 13, fontWeight: '700', color: colors.primary },
  suggestBody: { fontSize: 14, color: colors.text },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  replyLine: { width: 3, alignSelf: 'stretch', backgroundColor: colors.primary, borderRadius: 2 },
  replyName: { fontSize: 13, fontWeight: '700', color: colors.text },
  replyText: { fontSize: 13, color: colors.muted },
  composer: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#fff', paddingHorizontal: 8, paddingTop: 6, gap: 6 },
  input: { flex: 1, maxHeight: 120, backgroundColor: colors.screen, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, fontSize: 15, marginBottom: 2 },
  error: { color: colors.danger, textAlign: 'center', margin: 12 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', alignItems: 'center', justifyContent: 'center' },
  viewerBar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
});
