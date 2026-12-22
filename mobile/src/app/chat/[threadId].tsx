import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useChatStore } from '../../store/chat';
import { RemoteImage, colors } from '../../components/ui';
import { fileInfo, formatClock, imageUrl, messageKind, messageText } from '../../lib/messages';
import type { Message } from '../../types';

export default function Chat() {
  const { threadId, zaloId, name } = useLocalSearchParams<{ threadId: string; zaloId: string; name?: string }>();
  const key = `${zaloId}|${threadId}`;
  const messages = useChatStore(s => s.messages[key]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    useChatStore.getState().openConversation(zaloId, threadId)
      .then(() => setError(''))
      .catch(e => setError(e?.message || 'Lỗi tải tin nhắn'));
    return () => useChatStore.getState().closeConversation();
  }, [zaloId, threadId]);

  // Inverted list: newest first
  const data = useMemo(() => [...(messages || [])].reverse(), [messages]);

  const send = () => {
    const body = text;
    if (!body.trim()) return;
    setText('');
    useChatStore.getState().sendText(body).catch(e => Alert.alert('Gửi thất bại', e?.message || ''));
  };

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    useChatStore.getState().sendFile(a.uri, a.fileName || `image_${Date.now()}.jpg`, 'image').catch(e => Alert.alert('Gửi ảnh thất bại', e?.message || ''));
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    useChatStore.getState().sendFile(a.uri, a.fileName || `photo_${Date.now()}.jpg`, 'image').catch(e => Alert.alert('Gửi ảnh thất bại', e?.message || ''));
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    useChatStore.getState().sendFile(a.uri, a.name, 'file').catch(e => Alert.alert('Gửi file thất bại', e?.message || ''));
  };

  const attach = () => {
    Alert.alert('Gửi kèm', undefined, [
      { text: 'Ảnh từ thư viện', onPress: pickImage },
      { text: 'Chụp ảnh', onPress: takePhoto },
      { text: 'File', onPress: pickFile },
      { text: 'Huỷ', style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.title} numberOfLines={1}>{name || threadId}</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        {!messages && !error ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={m => String(m.msg_id)}
            renderItem={({ item, index }) => <Bubble m={item} showName={!item.is_self && !item.is_sent && data[index + 1]?.sender_id !== item.sender_id} />}
            onEndReached={() => { void useChatStore.getState().loadOlder(); }}
            onEndReachedThreshold={0.3}
            contentContainerStyle={{ paddingVertical: 8 }}
            ListFooterComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          />
        )}

        <View style={styles.composer}>
          <Pressable onPress={attach} hitSlop={8} style={styles.iconBtn}><Text style={styles.icon}>＋</Text></Pressable>
          <TextInput style={styles.input} placeholder="Nhập tin nhắn" value={text} onChangeText={setText} multiline />
          <Pressable onPress={send} hitSlop={8} style={styles.iconBtn} disabled={!text.trim()}>
            <Text style={[styles.sendText, !text.trim() && { opacity: 0.4 }]}>Gửi</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ m, showName }: { m: Message; showName: boolean }) {
  const self = !!(m.is_self || m.is_sent);
  const kind = messageKind(m);
  let body: React.ReactNode;

  if (m.is_recalled) {
    body = <Text style={styles.recalled}>Tin nhắn đã thu hồi</Text>;
  } else if (kind === 'image' || kind === 'sticker' || kind === 'video') {
    const caption = messageText(m.content);
    body = (
      <View>
        <RemoteImage uri={imageUrl(m)} style={kind === 'sticker' ? styles.sticker : styles.image} contentFit={kind === 'sticker' ? 'contain' : 'cover'} />
        {kind === 'video' && <Text style={styles.meta}>▶ Video</Text>}
        {!!caption && kind !== 'sticker' && <Text style={styles.text}>{caption}</Text>}
      </View>
    );
  } else if (kind === 'file') {
    const f = fileInfo(m);
    body = (
      <Pressable onPress={() => { if (f.url && !f.url.includes('/api/')) void Linking.openURL(f.url); }}>
        <Text style={styles.text}>📎 {f.name}</Text>
        {!!f.size && <Text style={styles.meta}>{(f.size / 1024 / 1024).toFixed(2)} MB</Text>}
      </Pressable>
    );
  } else if (kind === 'voice') {
    body = <Text style={styles.text}>🎤 Tin nhắn thoại</Text>;
  } else {
    body = <Text style={styles.text} selectable>{messageText(m.content) || '[Tin nhắn]'}</Text>;
  }

  return (
    <View style={[styles.bubbleRow, self ? { justifyContent: 'flex-end' } : null]}>
      <View style={[styles.bubble, self ? styles.bubbleSelf : styles.bubbleOther]}>
        {showName && !!m.sender_name && <Text style={styles.sender}>{m.sender_name}</Text>}
        {body}
        <Text style={styles.meta}>
          {formatClock(m.timestamp)}{m.pending ? ' · Đang gửi…' : ''}{m.failed ? ' · Gửi lỗi' : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 10 },
  back: { fontSize: 30, color: colors.primary, lineHeight: 30, paddingHorizontal: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  bubbleRow: { flexDirection: 'row', paddingHorizontal: 10, marginVertical: 2 },
  bubble: { maxWidth: '80%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleSelf: { backgroundColor: colors.bubbleSelf },
  bubbleOther: { backgroundColor: colors.bubbleOther },
  sender: { fontSize: 12, color: colors.primary, fontWeight: '600', marginBottom: 2 },
  text: { fontSize: 15, color: '#111827' },
  meta: { fontSize: 11, color: colors.muted, marginTop: 3, alignSelf: 'flex-end' },
  recalled: { fontSize: 14, color: colors.muted, fontStyle: 'italic' },
  image: { width: 220, height: 220, borderRadius: 10 },
  sticker: { width: 120, height: 120 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  iconBtn: { paddingHorizontal: 8, paddingVertical: 8 },
  icon: { fontSize: 24, color: colors.primary, lineHeight: 26 },
  input: { flex: 1, maxHeight: 120, backgroundColor: '#F3F4F6', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, fontSize: 15 },
  sendText: { color: colors.primary, fontSize: 16, fontWeight: '700' },
  error: { color: colors.danger, textAlign: 'center', margin: 12 },
});
