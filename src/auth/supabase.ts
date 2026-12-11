import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { env, isSupabaseConfigured } from '@/config/env';

import { secureStorage } from './secure-storage';

/**
 * `null` when Supabase is not configured; the app then offers demo sign-in only.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(env.supabaseUrl!, env.supabaseAnonKey!, {
      auth: {
        storage: secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        // No OAuth redirect URLs in a native app; avoid parsing window.location.
        detectSessionInUrl: false,
      },
    })
  : null;

/**
 * Supabase refreshes tokens on a timer. Timers do not run reliably while a
 * native app is suspended, so refresh only in the foreground and catch up when
 * the app returns (Supabase's recommended React Native setup).
 */
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
