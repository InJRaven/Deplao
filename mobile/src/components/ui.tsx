import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { authHeaders } from '../api/client';
import { needsAuth } from '../lib/messages';

export const colors = {
  primary: '#0068FF',
  bg: '#FFFFFF',
  muted: '#6B7280',
  border: '#E5E7EB',
  bubbleSelf: '#E5EFFF',
  bubbleOther: '#F3F4F6',
  danger: '#DC2626',
};

/** Image that sends the login header when the file is on the Boss. */
export function RemoteImage({ uri, style, contentFit = 'cover' }: { uri: string; style: any; contentFit?: 'cover' | 'contain' }) {
  if (!uri) return <View style={[style, { backgroundColor: colors.border }]} />;
  const source = needsAuth(uri) ? { uri, headers: authHeaders() } : { uri };
  return <Image source={source} style={style} contentFit={contentFit} cachePolicy="disk" transition={100} />;
}

export function Avatar({ uri, name, size = 44 }: { uri?: string; name: string; size?: number }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <RemoteImage uri={uri} style={style} />;
  const letter = (name || '?').trim().charAt(0).toUpperCase();
  return (
    <View style={[style, styles.fallback]}>
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: size * 0.4 }}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
