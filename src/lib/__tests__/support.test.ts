import { deviceSummary, openSupportEmail, supportMailto } from '../support';

// `mock` prefix lets jest.mock's hoisted factory reference it.
const mockEnv: { appEnv: string; supportEmail?: string } = { appEnv: 'preview' };
jest.mock('@/config/env', () => ({
  get env() {
    return mockEnv;
  },
}));

afterEach(() => {
  mockEnv.supportEmail = undefined;
});

describe('support', () => {
  it('summarises the device without secrets', () => {
    const s = deviceSummary({ 'Data source': 'demo', Empty: undefined });
    expect(s).toContain('App: LEM 1.0.0');
    expect(s).toContain('Environment: preview');
    expect(s).toContain('Data source: demo');
    expect(s).not.toContain('Empty');
  });

  it('has no channel when no support email is configured', async () => {
    expect(supportMailto('a', 'b')).toBeNull();
    await expect(openSupportEmail('a', 'b')).resolves.toBe(false);
  });

  it('builds an encoded mailto link', () => {
    mockEnv.supportEmail = 'help@example.com';
    expect(supportMailto('Problem & help', 'line 1\nline 2')).toBe(
      'mailto:help@example.com?subject=Problem%20%26%20help&body=line%201%0Aline%202',
    );
  });
});
