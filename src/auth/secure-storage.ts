/**
 * Storage adapter that keeps auth tokens in the OS keychain / keystore.
 *
 * Why not AsyncStorage: it is plain text on disk, readable from a device backup
 * or a rooted phone. Refresh tokens are long-lived credentials.
 *
 * Why chunking: a Supabase session (access JWT + refresh token + user JSON) is
 * often 2-4 KB, and some iOS versions reject Keychain values above ~2 KB. We
 * split values into 1800-byte chunks plus a small index entry.
 *
 * On web (Expo web preview) SecureStore is unavailable; fall back to
 * localStorage, which is acceptable for a dev preview only.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK = 1800;
// SecureStore keys allow only [A-Za-z0-9._-].
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const webStorage: KeyValueStorage = {
  getItem: async (k) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
  setItem: async (k, v) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
  },
  removeItem: async (k) => {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
  },
};

export function createChunkedSecureStorage(
  store: Pick<typeof SecureStore, 'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'> = SecureStore,
): KeyValueStorage {
  const countKey = (k: string) => `${safeKey(k)}.n`;
  const partKey = (k: string, i: number) => `${safeKey(k)}.${i}`;

  async function removeItem(key: string) {
    const n = Number((await store.getItemAsync(countKey(key))) ?? 0);
    await Promise.all(Array.from({ length: n }, (_, i) => store.deleteItemAsync(partKey(key, i))));
    await store.deleteItemAsync(countKey(key));
  }

  return {
    async getItem(key) {
      const raw = await store.getItemAsync(countKey(key));
      if (raw === null) return null;
      const n = Number(raw);
      const parts = await Promise.all(Array.from({ length: n }, (_, i) => store.getItemAsync(partKey(key, i))));
      // A missing chunk means a write was interrupted (app killed mid-save).
      // Treat as signed out rather than handing Supabase corrupt JSON.
      if (parts.some((p) => p === null)) {
        await removeItem(key);
        return null;
      }
      return parts.join('');
    },
    async setItem(key, value) {
      await removeItem(key);
      const parts: string[] = [];
      for (let i = 0; i < value.length; i += CHUNK) parts.push(value.slice(i, i + CHUNK));
      await Promise.all(parts.map((p, i) => store.setItemAsync(partKey(key, i), p)));
      // Write the index last so a crash mid-write leaves no readable value.
      await store.setItemAsync(countKey(key), String(parts.length));
    },
    removeItem,
  };
}

export const secureStorage: KeyValueStorage = Platform.OS === 'web' ? webStorage : createChunkedSecureStorage();
