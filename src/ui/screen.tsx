import { onlineManager } from '@tanstack/react-query';
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { useDataSource } from '@/data/data-source-provider';
import { useRealtimeState } from '@/realtime/realtime-provider';

import { AppText, Dot } from './primitives';
import { space, useTheme, type Tone } from './theme';

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  );
}

/**
 * Standard screen: safe area, large title, pull-to-refresh.
 * `onRefresh` should return the refetch promise so the spinner tracks it.
 */
export function Screen({
  title,
  subtitle,
  right,
  children,
  onRefresh,
  scroll = true,
  edges = ['top'],
  contentStyle,
}: {
  title?: string;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  onRefresh?: () => Promise<unknown>;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const header = title ? (
    <View style={styles.header}>
      <View style={{ flex: 1, gap: space.xs }}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <AppText variant="caption" tone="faint">
              {subtitle}
            </AppText>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {right}
    </View>
  ) : null;

  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: t.c.bg }]}>
      <StatusStrip />
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={t.c.textFaint} />
            ) : undefined
          }>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, styles.content, contentStyle]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

/**
 * One quiet line telling the operator how far to trust what they see:
 * offline (cached), demo (simulated) or live stream reconnecting.
 */
export function StatusStrip() {
  const t = useTheme();
  const online = useIsOnline();
  const ds = useDataSource();
  const rt = useRealtimeState();
  const { status } = useAuth();

  // Signed out (login, help, legal): there is no plant data on screen to qualify.
  if (status !== 'signed-in') return null;

  let tone: Tone | null = null;
  let text = '';
  if (!online) {
    tone = 'warn';
    text = 'Offline · showing saved data';
  } else if (ds.kind === 'demo') {
    tone = 'info';
    text = 'Demo plant · simulated data';
  } else if (rt === 'connecting') {
    tone = 'muted';
    text = 'Connecting to live updates';
  } else if (rt === 'closed') {
    tone = 'warn';
    text = 'Live updates paused · refreshing every 30 s';
  }
  if (!tone) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.strip, { backgroundColor: t.c.bg, borderBottomColor: t.c.border }]}>
      <Dot tone={tone} size={6} />
      <AppText variant="mono" tone={tone === 'warn' ? 'warn' : 'faint'} style={{ fontSize: 12 }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: space.sm,
    paddingHorizontal: space.xs,
  },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxxl * 2, gap: space.xl },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
});
