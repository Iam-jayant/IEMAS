import Constants from 'expo-constants';
import { useState } from 'react';
import { View } from 'react-native';

import { apiBaseUrl, env, isSupabaseConfigured, wsAlertsUrl } from '@/config/env';
import { useDataSource } from '@/data/data-source-provider';
import { logger } from '@/lib/logger';
import { useRealtimeState } from '@/realtime/realtime-provider';
import { usePreferences } from '@/state/preferences';
import { AppText, Button, Card, KeyValue } from '@/ui/primitives';
import { Screen, useIsOnline } from '@/ui/screen';
import { space } from '@/ui/theme';

/**
 * Field-debugging screen (non-production builds). Shows effective config and
 * the in-memory log ring, so a tester can screenshot it into a bug report.
 * Never shows tokens or keys.
 */
export default function DiagnosticsScreen() {
  const ds = useDataSource();
  const prefs = usePreferences();
  const rt = useRealtimeState();
  const online = useIsOnline();
  const [logs, setLogs] = useState(() => logger.recent().reverse());

  return (
    <Screen edges={[]}>
      <Card style={{ gap: space.xxs }}>
        <KeyValue label="App env" value={env.appEnv} />
        <KeyValue label="Data source" value={ds.kind} />
        <KeyValue label="API" value={prefs.apiUrlOverride ?? apiBaseUrl} />
        <KeyValue label="WebSocket" value={wsAlertsUrl} />
        <KeyValue label="Realtime" value={rt} />
        <KeyValue label="Network" value={online ? 'online' : 'offline'} />
        <KeyValue label="Supabase" value={isSupabaseConfigured ? 'configured' : 'not configured'} />
        <KeyValue label="Expo SDK" value={Constants.expoConfig?.sdkVersion ?? '—'} />
      </Card>
      <Card style={{ gap: space.sm }}>
        <AppText variant="heading">Recent logs</AppText>
        <Button compact variant="secondary" label="Refresh" onPress={() => setLogs(logger.recent().reverse())} />
        {logs.length === 0 ? <AppText tone="muted">No log entries yet.</AppText> : null}
        {logs.slice(0, 60).map((l, i) => (
          <View key={i} style={{ gap: 2 }}>
            <AppText variant="caption" tone={l.level === 'error' ? 'critical' : l.level === 'warn' ? 'warn' : 'faint'}>
              {l.at.slice(11, 19)} {l.level.toUpperCase()} [{l.scope}]
            </AppText>
            <AppText variant="mono" style={{ fontSize: 12 }}>
              {l.message}
            </AppText>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
