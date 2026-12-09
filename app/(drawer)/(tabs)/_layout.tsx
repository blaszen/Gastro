import React from 'react';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useT } from '../../../lib/i18n';
import { Tabs } from 'expo-router';
import { Platform } from 'react-native';

import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import { tc, useThemeMode } from "../../../lib/theme";

function TabBarIcon(props: {
  name: React.ComponentProps<typeof FontAwesome>['name'];
  color: string;
}) {
  useThemeMode();
  return <FontAwesome size={22} style={{ marginBottom: -3 }} {...props} />;
}

export default function TabLayout() {
  useThemeMode();
  const t = useT();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#f59e0b', // Amber accent for active tab
        tabBarInactiveTintColor: '#71717a', // Muted gray for inactive tabs
        headerShown: useClientOnlyValue(false, true),
        tabBarStyle: {
          backgroundColor: tc("#0f1115"), // Dark base color matching screen canvases
          borderTopColor: tc("#27272a"), // Subtle dark border line
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 88 : 64,
          paddingBottom: Platform.OS === 'ios' ? 28 : 10,
          paddingTop: 8,
          elevation: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color }) => <TabBarIcon name="cutlery" color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          title: t('tabs.search'),
          tabBarIcon: ({ color }) => <TabBarIcon name="search" color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="three"
        options={{
          title: t('tabs.create'),
          tabBarIcon: ({ color }) => <TabBarIcon name="pencil" color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="five"
        options={{
          title: t('tabs.videos'),
          tabBarIcon: ({ color }) => <TabBarIcon name="play-circle" color={color} />,
          headerShown: false,
        }}
      />
    </Tabs>
  );
}