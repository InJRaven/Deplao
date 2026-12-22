import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useSessionStore } from '../store/session';
import { colors } from '../components/ui';

export default function Index() {
  const status = useSessionStore(s => s.status);
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  return <Redirect href={status === 'ready' ? '/conversations' : '/login'} />;
}
