/**
 * TanStack Query configuration: retry policy, offline cache, and wiring to
 * React Native's app-state and network-state signals.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

import { AppError, toAppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export function shouldRetry(failureCount: number, error: unknown): boolean {
  const e = toAppError(error);
  // Never retry what will fail again identically: 4xx, contract mismatch.
  if (!e.retryable) return false;
  return failureCount < 3;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 15_000),
        staleTime: 15_000,
        // Keep cached data around long enough to be persisted and shown offline.
        gcTime: 24 * 60 * 60_000,
        refetchOnReconnect: true,
        // Network mode "offlineFirst": try cache, pause fetches while offline
        // instead of failing them, resume automatically on reconnect.
        networkMode: 'offlineFirst',
      },
      mutations: {
        retry: (count, error) => {
          // Mutations are only retried for transient transport errors; a 4xx is final.
          const e = toAppError(error);
          return (e.kind === 'network' || e.kind === 'timeout') && count < 2;
        },
        networkMode: 'online',
        onError: (error) => logger.warn('mutation', toAppError(error).message),
      },
    },
  });
}

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'lem.query-cache',
  throttleTime: 2_000,
});

/** Bump on any breaking change to cached shapes; also busted per app version. */
export const CACHE_BUSTER = `v1-${Constants.expoConfig?.version ?? '0'}`;

/** Only persist successful, non-sensitive, non-volatile queries. */
export function shouldPersistQuery(query: { state: { status: string }; queryKey: readonly unknown[] }): boolean {
  if (query.state.status !== 'success') return false;
  const [, scope] = query.queryKey;
  return scope === 'meters' || scope === 'readings' || scope === 'alerts' || scope === 'thresholds';
}

let wired = false;
/** Connect TanStack Query to RN app focus and NetInfo. Call once at startup. */
export function wireReactNativeSignals() {
  if (wired || Platform.OS === 'web') return;
  wired = true;
  AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      // isInternetReachable is null while unknown; only treat explicit false as offline.
      setOnline(Boolean(state.isConnected) && state.isInternetReachable !== false);
    }),
  );
}

export { AppError };
