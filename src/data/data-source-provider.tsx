/**
 * Builds the active DataSource from preferences + auth and provides it to the
 * tree. Rebuilt only when an input that changes the wiring changes.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useAuth } from '@/auth/auth-provider';
import { apiBaseUrl, deriveWsUrl, env, wsAlertsUrl } from '@/config/env';
import { createHttpClient } from '@/lib/http';
import { usePreferences } from '@/state/preferences';

import { createDemoDataSource } from './demo/demo-data-source';
import { createLiveDataSource } from './live/live-data-source';
import type { DataSource } from './types';

const DataSourceContext = createContext<DataSource | null>(null);

export function DataSourceProvider({ children }: { children: ReactNode }) {
  const { dataSource, apiUrlOverride, chaosMode } = usePreferences();
  const { getAccessToken, signOut, mode } = useAuth();

  // A demo session must never call the real backend, whatever the preference says.
  const effective = mode === 'demo' ? 'demo' : dataSource;

  const ds = useMemo<DataSource>(() => {
    if (effective === 'demo') return createDemoDataSource({ failureRate: chaosMode ? 0.25 : 0 });
    const base = (apiUrlOverride ?? apiBaseUrl).replace(/\/+$/, '');
    const http = createHttpClient({
      baseUrl: base,
      timeoutMs: env.requestTimeoutMs,
      getToken: getAccessToken,
      onUnauthorized: () => {
        // The backend verifies Supabase JWTs; a 401 after the client already
        // refreshed the token means the session is dead: sign out cleanly.
        if (mode === 'supabase') void signOut();
      },
    });
    return createLiveDataSource(http, apiUrlOverride ? deriveWsUrl(base) : wsAlertsUrl, getAccessToken);
  }, [effective, apiUrlOverride, chaosMode, getAccessToken, signOut, mode]);

  return <DataSourceContext.Provider value={ds}>{children}</DataSourceContext.Provider>;
}

export function useDataSource(): DataSource {
  const ds = useContext(DataSourceContext);
  if (!ds) throw new Error('useDataSource must be used inside <DataSourceProvider>');
  return ds;
}
