/**
 * Authentication state for the whole app.
 *
 * Two modes:
 *  - `supabase`: email + password against Supabase Auth. The access token is
 *    attached to every backend request as a Bearer token.
 *  - `demo`:     a local session with no credentials, used with the demo data
 *    source (and when Supabase is not configured for this build).
 *
 * The demo session is a flag in SecureStore, not a fake JWT: nothing is ever
 * sent to the backend on its behalf.
 */
import type { Session } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { setPreferences } from '@/state/preferences';

import { supabase } from './supabase';

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out';
export type AuthMode = 'supabase' | 'demo';

export interface AuthUser {
  id: string;
  email: string | null;
}

interface AuthContextValue {
  status: AuthStatus;
  mode: AuthMode | null;
  user: AuthUser | null;
  supabaseAvailable: boolean;
  signInWithPassword(email: string, password: string): Promise<void>;
  signInDemo(): Promise<void>;
  /** Sends a reset link. Resolves the same way whether or not the email exists. */
  requestPasswordReset(email: string): Promise<void>;
  /** `everywhere` revokes every session of this account (lost phone). */
  signOut(opts?: { everywhere?: boolean }): Promise<void>;
  getAccessToken(): Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_FLAG = 'lem.demo-session';
const DEMO_USER: AuthUser = { id: 'demo-user', email: 'demo@lem.app' };

const flag = {
  get: () =>
    Platform.OS === 'web'
      ? Promise.resolve(typeof localStorage !== 'undefined' ? localStorage.getItem(DEMO_FLAG) : null)
      : SecureStore.getItemAsync(DEMO_FLAG),
  set: () =>
    Platform.OS === 'web'
      ? Promise.resolve(localStorage.setItem(DEMO_FLAG, '1'))
      : SecureStore.setItemAsync(DEMO_FLAG, '1'),
  clear: () =>
    Platform.OS === 'web'
      ? Promise.resolve(typeof localStorage !== 'undefined' ? localStorage.removeItem(DEMO_FLAG) : undefined)
      : SecureStore.deleteItemAsync(DEMO_FLAG),
};

function toUser(session: Session | null): AuthUser | null {
  return session ? { id: session.user.id, email: session.user.email ?? null } : null;
}

/** Map Supabase errors to copy an operator understands. */
function authErrorMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return 'Email or password is incorrect.';
  if (m.includes('email not confirmed')) return 'Confirm your email address first, then sign in.';
  if (m.includes('rate') || m.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('network') || m.includes('fetch')) return 'Cannot reach the sign-in server. Check your connection.';
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          if (!cancelled && data.session) {
            sessionRef.current = data.session;
            setUser(toUser(data.session));
            setMode('supabase');
            setStatus('signed-in');
            return;
          }
        }
        const demo = await flag.get();
        if (cancelled) return;
        if (demo) {
          setUser(DEMO_USER);
          setMode('demo');
          setStatus('signed-in');
        } else {
          setStatus('signed-out');
        }
      } catch (e) {
        // Keychain can be unavailable right after a device restart (before
        // first unlock). Fall back to signed out instead of a blank screen.
        logger.error('auth', e, { phase: 'restore' });
        if (!cancelled) setStatus('signed-out');
      }
    })();

    const sub = supabase?.auth.onAuthStateChange((event, session) => {
      sessionRef.current = session;
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setMode(null);
        setStatus('signed-out');
      } else if (session) {
        setUser(toUser(session));
        setMode('supabase');
        setStatus('signed-in');
      }
    });

    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new AppError('validation', 'Sign-in is not configured for this build. Use demo mode.');
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new AppError('unauthorized', authErrorMessage(error.message));
    sessionRef.current = data.session;
    await flag.clear();
    setPreferences({ dataSource: 'live' });
    setUser(toUser(data.session));
    setMode('supabase');
    setStatus('signed-in');
  }, []);

  const signInDemo = useCallback(async () => {
    await flag.set();
    setPreferences({ dataSource: 'demo' });
    setUser(DEMO_USER);
    setMode('demo');
    setStatus('signed-in');
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase)
      throw new AppError('validation', 'Password reset is not set up for this build. Ask your plant administrator.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    // Do not reveal whether an account exists; only surface transport / rate limits.
    if (error && /rate|too many|network|fetch/i.test(error.message)) {
      throw new AppError('validation', authErrorMessage(error.message));
    }
  }, []);

  const signOut = useCallback(
    async (opts?: { everywhere?: boolean }) => {
      try {
        if (mode === 'supabase' && supabase) {
          // `local` scope: always succeeds offline; revokes only this device.
          await supabase.auth.signOut({ scope: opts?.everywhere ? 'global' : 'local' });
        }
      } catch (e) {
        logger.warn('auth', 'remote sign-out failed; clearing local session anyway', e);
      } finally {
        await flag.clear().catch(() => undefined);
        sessionRef.current = null;
        setUser(null);
        setMode(null);
        setStatus('signed-out');
      }
    },
    [mode],
  );

  const getAccessToken = useCallback(async () => {
    if (!supabase || mode !== 'supabase') return null;
    // getSession() refreshes an expired access token using the refresh token.
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, [mode]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      mode,
      user,
      supabaseAvailable: Boolean(supabase),
      signInWithPassword,
      signInDemo,
      requestPasswordReset,
      signOut,
      getAccessToken,
    }),
    [status, mode, user, signInWithPassword, signInDemo, requestPasswordReset, signOut, getAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
