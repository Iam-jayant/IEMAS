import { createChunkedSecureStorage } from '../secure-storage';

function memoryStore() {
  const m = new Map<string, string>();
  return {
    m,
    getItemAsync: jest.fn(async (k: string) => m.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void m.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void m.delete(k)),
  };
}

test('round-trips a value larger than one keychain entry', async () => {
  const store = memoryStore();
  const s = createChunkedSecureStorage(store);
  const big = 'x'.repeat(5000);
  await s.setItem('sb-auth-token', big);
  expect(store.m.size).toBe(4); // 3 chunks + count
  expect(await s.getItem('sb-auth-token')).toBe(big);
});

test('sanitises keys SecureStore would reject', async () => {
  const store = memoryStore();
  const s = createChunkedSecureStorage(store);
  await s.setItem('sb:abc/auth token', 'v');
  for (const k of store.m.keys()) expect(k).toMatch(/^[A-Za-z0-9._-]+$/);
});

test('shrinking a value removes stale chunks', async () => {
  const store = memoryStore();
  const s = createChunkedSecureStorage(store);
  await s.setItem('k', 'y'.repeat(4000));
  await s.setItem('k', 'short');
  expect(store.m.size).toBe(2);
  expect(await s.getItem('k')).toBe('short');
});

test('a missing chunk (interrupted write) reads as signed out, not corrupt JSON', async () => {
  const store = memoryStore();
  const s = createChunkedSecureStorage(store);
  await s.setItem('k', 'z'.repeat(4000));
  store.m.delete('k.1');
  expect(await s.getItem('k')).toBeNull();
  expect(store.m.size).toBe(0);
});

test('missing key returns null', async () => {
  expect(await createChunkedSecureStorage(memoryStore()).getItem('nope')).toBeNull();
});
