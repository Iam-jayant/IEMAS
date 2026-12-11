import { NativeTabs } from 'expo-router/native-tabs';

import { useAlerts } from '@/data/hooks';
import { useTheme } from '@/ui/theme';

/**
 * Platform-native tab bar (UITabBarController on iOS, Material bottom
 * navigation on Android) instead of a JS re-implementation: correct haptics,
 * accessibility, and iOS 26 Liquid Glass for free.
 */
export default function TabsLayout() {
  const t = useTheme();
  const { data: alerts } = useAlerts({ activeOnly: true });
  const unacknowledged = alerts?.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <NativeTabs
      backgroundColor={t.c.bg}
      indicatorColor={t.c.accentWash}
      tintColor={t.c.accentInk}
      iconColor={{ default: t.c.textFaint, selected: t.c.accentInk }}
      labelStyle={{ default: { color: t.c.textFaint }, selected: { color: t.c.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Overview</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.xyaxis.line" md="show_chart" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="meters">
        <NativeTabs.Trigger.Label>Meters</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gauge.with.dots.needle.67percent" md="speed" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="alerts">
        <NativeTabs.Trigger.Label>Alerts</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} md="notifications" />
        <NativeTabs.Trigger.Badge hidden={unacknowledged === 0}>
          {unacknowledged > 99 ? '99+' : String(unacknowledged)}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="assistant">
        <NativeTabs.Trigger.Label>Assistant</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left', selected: 'bubble.left.fill' }} md="chat" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
