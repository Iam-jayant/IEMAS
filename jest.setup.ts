/* Global test setup: replace native modules that have no JS implementation. */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void store.delete(k)),
    __store: store,
  };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Error: 'error', Warning: 'warning', Success: 'success' },
}));

// expo-constants reads native manifest data. Mocking it also sidesteps a
// jest-expo stack-trace parsing bug with "(" in the project path (see
// CONTRIBUTING.md, "Folder name gotcha").
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { name: 'LEM', version: '1.0.0', runtimeVersion: { policy: 'appVersion' } } },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
