import { createWebSocketRealtime } from '../live/websocket-realtime';
import type { ConnectionState } from '../types';

/** Minimal controllable WebSocket double. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
  }
  // test helpers
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(obj: unknown) {
    this.onmessage?.({ data: typeof obj === 'string' ? obj : JSON.stringify(obj) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

function setup() {
  FakeSocket.instances = [];
  const states: ConnectionState[] = [];
  const messages: unknown[] = [];
  const conn = createWebSocketRealtime(
    'wss://x/ws/alerts',
    { onMessage: (m) => messages.push(m), onState: (s) => states.push(s) },
    { WebSocketImpl: FakeSocket as never, random: () => 0.5, pingIntervalMs: 1000, pongTimeoutMs: 500 },
  );
  return { conn, states, messages, last: () => FakeSocket.instances[FakeSocket.instances.length - 1] };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('connects, parses known messages and drops unknown/malformed ones', () => {
  const { conn, states, messages, last } = setup();
  conn.start();
  last().open();
  last().receive({ type: 'connected', message: 'hi' });
  last().receive({ type: 'something_new' });
  last().receive('not json');
  expect(states).toEqual(['connecting', 'open']);
  expect(messages).toEqual([{ type: 'connected', message: 'hi' }]);
});

test('reconnects with backoff after the server drops the socket', () => {
  const { conn, last } = setup();
  conn.start();
  last().open();
  last().drop();
  expect(FakeSocket.instances).toHaveLength(1);
  jest.advanceTimersByTime(600); // jittered 0.5 * 1000ms
  expect(FakeSocket.instances).toHaveLength(2);
});

test('detects a half-open socket via missing pong and reconnects', () => {
  const { conn, last } = setup();
  conn.start();
  const first = last();
  first.open();
  jest.advanceTimersByTime(1000); // ping sent
  expect(first.sent).toContain('ping');
  jest.advanceTimersByTime(500); // no pong within timeout
  expect(first.closed).toBe(true);
  jest.advanceTimersByTime(1000);
  expect(FakeSocket.instances.length).toBeGreaterThan(1);
});

test('any inbound frame counts as liveness', () => {
  const { conn, last } = setup();
  conn.start();
  const s = last();
  s.open();
  jest.advanceTimersByTime(1000);
  s.receive({ type: 'pong' });
  jest.advanceTimersByTime(499);
  expect(s.closed).toBe(false);
});

test('stop() cancels a pending reconnect and does not reopen', () => {
  const { conn, states, last } = setup();
  conn.start();
  last().open();
  last().drop();
  conn.stop('background');
  jest.advanceTimersByTime(60_000);
  expect(FakeSocket.instances).toHaveLength(1);
  expect(states[states.length - 1]).toBe('paused');
});

test('start() is idempotent', () => {
  const { conn } = setup();
  conn.start();
  conn.start();
  expect(FakeSocket.instances).toHaveLength(1);
});

describe('authentication', () => {
  function setupWithToken(getToken: () => Promise<string | null>) {
    FakeSocket.instances = [];
    const conn = createWebSocketRealtime(
      'wss://x/ws/alerts',
      { onMessage: () => undefined, onState: () => undefined },
      { WebSocketImpl: FakeSocket as never, random: () => 0.5, getToken },
    );
    return { conn, last: () => FakeSocket.instances[FakeSocket.instances.length - 1] };
  }

  test('sends the access token as ?token= (WebSockets cannot carry headers)', async () => {
    const { conn, last } = setupWithToken(async () => 'a.b c');
    conn.start();
    await Promise.resolve();
    await Promise.resolve();
    expect(last().url).toBe('wss://x/ws/alerts?token=a.b%20c');
  });

  test('a token that arrives after stop() does not open a socket', async () => {
    let resolve!: (t: string) => void;
    const { conn } = setupWithToken(() => new Promise((r) => (resolve = r)));
    conn.start();
    conn.stop('background');
    resolve('late');
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeSocket.instances).toHaveLength(0);
  });

  test('reconnects after a 4401 (expired token) and reads a fresh token', async () => {
    const tokens = ['old', 'new'];
    const { conn, last } = setupWithToken(async () => tokens.shift() ?? null);
    conn.start();
    await Promise.resolve();
    await Promise.resolve();
    expect(last().url).toContain('token=old');
    last().drop(4401);
    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();
    expect(last().url).toContain('token=new');
  });
});
