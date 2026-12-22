import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSessionStore } from '../store/session';
import { colors } from '../components/ui';

export default function Login() {
  const saved = useSessionStore.getState();
  const [bossUrl, setBossUrl] = useState(saved.bossUrl);
  const [username, setUsername] = useState(saved.username);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!bossUrl.trim() || !username.trim() || !password) { setError('Nhập đủ địa chỉ, tài khoản và mật khẩu'); return; }
    setBusy(true);
    setError('');
    try {
      await useSessionStore.getState().login(bossUrl, username, password);
      router.replace('/conversations');
    } catch (e: any) {
      setError(e?.message || 'Đăng nhập thất bại');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior="height" style={styles.wrap}>
        <Text style={styles.title}>Deplao</Text>
        <Text style={styles.subtitle}>Đăng nhập tài khoản nhân viên</Text>

        <Text style={styles.label}>Địa chỉ máy chủ</Text>
        <TextInput style={styles.input} value={bossUrl} onChangeText={setBossUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />

        <Text style={styles.label}>Tài khoản</Text>
        <TextInput style={styles.input} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />

        <Text style={styles.label}>Mật khẩu</Text>
        <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={submit} />

        {!!error && <Text style={styles.error}>{error}</Text>}

        <Pressable style={[styles.button, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Đăng nhập</Text>}
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 32, fontWeight: '700', color: colors.primary, textAlign: 'center' },
  subtitle: { fontSize: 15, color: colors.muted, textAlign: 'center', marginBottom: 32, marginTop: 4 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  error: { color: colors.danger, marginTop: 14 },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
