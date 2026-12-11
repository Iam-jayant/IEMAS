/**
 * Remote kill switches for a staged rollout:
 *
 *  - maintenance_message  → full-screen notice (backend migration, incident)
 *  - min_supported_version → full-screen "Update required" for builds that can
 *                            no longer talk to the backend safely
 *
 * Config lives in the Supabase `app_config` table (one row per platform,
 * publicly readable; see supabase/migrations). If it cannot be fetched the app
 * FAILS OPEN: a config outage must never lock every user out.
 */
import { useQuery } from '@tanstack/react-query';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { supabase } from '@/auth/supabase';
import { APP_VERSION } from '@/content/release-notes';
import { isOlder } from '@/domain/version';
import { logger } from '@/lib/logger';
import { BrandMark } from '@/ui/boot-screen';
import { AppText, Button } from '@/ui/primitives';
import { space, useTheme } from '@/ui/theme';

const ConfigSchema = z.object({
  min_supported_version: z.string().nullish(),
  latest_version: z.string().nullish(),
  maintenance_message: z.string().nullish(),
  store_url: z.string().url().nullish(),
});
export type RemoteConfig = z.infer<typeof ConfigSchema>;

export type GateState =
  | { kind: 'ok'; updateAvailable: boolean; storeUrl?: string | null }
  | { kind: 'maintenance'; message: string }
  | { kind: 'update-required'; storeUrl?: string | null };

/** Pure decision, unit-tested. */
export function evaluateGate(config: RemoteConfig | null | undefined, version: string): GateState {
  if (!config) return { kind: 'ok', updateAvailable: false };
  if (config.maintenance_message?.trim()) return { kind: 'maintenance', message: config.maintenance_message.trim() };
  if (config.min_supported_version && isOlder(version, config.min_supported_version)) {
    return { kind: 'update-required', storeUrl: config.store_url };
  }
  return {
    kind: 'ok',
    updateAvailable: Boolean(config.latest_version && isOlder(version, config.latest_version)),
    storeUrl: config.store_url,
  };
}

export function useRemoteConfig() {
  return useQuery({
    queryKey: ['app-config', Platform.OS],
    enabled: Boolean(supabase),
    staleTime: 60 * 60_000,
    refetchOnReconnect: true,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('app_config')
        .select('min_supported_version, latest_version, maintenance_message, store_url')
        .eq('platform', Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web')
        .maybeSingle();
      if (error) throw new Error(error.message);
      const parsed = ConfigSchema.safeParse(data ?? {});
      if (!parsed.success) {
        logger.warn('config', 'invalid app_config row; ignoring');
        return null;
      }
      return parsed.data;
    },
  });
}

export function useGate(): GateState {
  const { data } = useRemoteConfig();
  return evaluateGate(data, APP_VERSION);
}

export function UpdateGate({ children }: { children: React.ReactNode }) {
  const gate = useGate();
  const remote = useRemoteConfig();
  if (gate.kind === 'ok') return <>{children}</>;
  return (
    <GateScreen
      title={gate.kind === 'maintenance' ? 'Down for maintenance' : 'Update required'}
      body={
        gate.kind === 'maintenance'
          ? gate.message
          : `This version (${APP_VERSION}) can no longer connect to the plant. Install the latest version to continue.`
      }
      action={
        gate.kind === 'update-required' && gate.storeUrl
          ? { label: 'Update now', onPress: () => void Linking.openURL(gate.storeUrl!) }
          : { label: 'Try again', onPress: () => void remote.refetch(), loading: remote.isFetching }
      }
    />
  );
}

function GateScreen({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: { label: string; onPress: () => void; loading?: boolean };
}) {
  const t = useTheme();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.c.bg }]}>
      <View style={styles.center} accessibilityRole="alert">
        <BrandMark size={72} />
        <AppText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
          {title}
        </AppText>
        <AppText tone="muted" style={{ textAlign: 'center' }}>
          {body}
        </AppText>
      </View>
      <Button label={action.label} onPress={action.onPress} loading={action.loading} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.lg },
});
