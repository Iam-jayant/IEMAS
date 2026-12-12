import { Bell, Gauge, LayoutDashboard, MessageSquare, Settings } from '@/ui/icons';
import { Tabs } from 'expo-router/js-tabs';

import { useAlerts } from '@/data/hooks';
import type { LucideIcon } from '@/ui/icons';
import { font, hairline, useTheme } from '@/ui/theme';

function icon(Glyph: LucideIcon) {
  function TabIcon({ color }: { color: unknown }) {
    return <Glyph size={20} color={String(color)} strokeWidth={1.5} />;
  }
  return TabIcon;
}

/**
 * Web preview only. NativeTabs renders a top bar on web that overlaps screen
 * titles, so the browser build uses the JS bottom tab bar instead. iOS and
 * Android keep the platform-native tab bar from _layout.tsx.
 */
export default function TabsLayoutWeb() {
  const t = useTheme();
  const { data: alerts } = useAlerts({ activeOnly: true });
  const unacknowledged = alerts?.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        tabBarActiveTintColor: t.c.accentInk,
        tabBarInactiveTintColor: t.c.textFaint,
        tabBarStyle: {
          backgroundColor: t.c.bg,
          borderTopColor: t.c.border,
          borderTopWidth: hairline,
          minHeight: 62,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11 },
        tabBarBadgeStyle: { backgroundColor: t.c.critical, color: '#fff', fontFamily: font.semibold, fontSize: 10 },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: icon(LayoutDashboard) }} />
      <Tabs.Screen name="meters" options={{ title: 'Meters', tabBarIcon: icon(Gauge) }} />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarIcon: icon(Bell),
          tabBarBadge: unacknowledged ? Math.min(unacknowledged, 99) : undefined,
        }}
      />
      <Tabs.Screen name="assistant" options={{ title: 'Assistant', tabBarIcon: icon(MessageSquare) }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon(Settings) }} />
    </Tabs>
  );
}
