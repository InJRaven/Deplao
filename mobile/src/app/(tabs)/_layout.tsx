import React from 'react';
import { Tabs } from 'expo-router';
import { Icon, colors, type IconName } from '../../components/ui';
import { MAIN_FILTER, encodeFilter, useChatStore } from '../../store/chat';
import { useSessionStore } from '../../store/session';

const MAIN = encodeFilter(MAIN_FILTER);

function tabIcon(active: IconName, inactive: IconName) {
  const TabIcon = ({ focused, color }: { focused: boolean; color: unknown }) => <Icon name={focused ? active : inactive} size={24} color={String(color)} />;
  return TabIcon;
}

export default function TabsLayout() {
  const zaloId = useSessionStore(s => s.activeAccountId);
  // Unread conversations of the main list, for the tab badge
  const unread = useChatStore(s => (s.lists[`${zaloId}|${MAIN}|`]?.items || []).filter(c => c.unread_count > 0).length);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11 },
      }}
    >
      <Tabs.Screen name="chats" options={{ title: 'Tin nhắn', tabBarIcon: tabIcon('chatbubble-ellipses', 'chatbubble-ellipses-outline'), tabBarBadge: unread || undefined }} />
      <Tabs.Screen name="contacts" options={{ title: 'Danh bạ', tabBarIcon: tabIcon('people', 'people-outline') }} />
      <Tabs.Screen name="me" options={{ title: 'Cá nhân', tabBarIcon: tabIcon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
