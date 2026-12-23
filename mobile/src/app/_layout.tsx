import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useSessionStore } from '../store/session';
import { UiHost } from '../components/ui';

export default function RootLayout() {
  useEffect(() => { void useSessionStore.getState().restore(); }, []);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }} />
      <UiHost />
    </SafeAreaProvider>
  );
}
