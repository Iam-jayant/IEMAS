/**
 * Resilient client for the backend's `/ws/alerts` stream.
 *
 * Failure modes handled:
 *  - server restart / deploy        -> reconnect with jittered exponential backoff
 *  - "half-open" socket (phone moved
 *    between Wi-Fi and LTE, NAT timed
 *    out) where no close event fires -> app-level ping every 25s; if nothing
 *                                       comes back within 10s, force reconnect
 *  - app backgrounded               -> owner calls stop('background'); iOS would
 *                                       kill the socket anyway
 *  - malformed / unknown messages   -> logged and dropped, never crash
 *  - stop() during CONNECTING       -> socket closed as soon as it opens
 */
import { RealtimeMessageSchema } from '@/domain/models';
import { backoffDelay } from '@/lib/backoff';
import { logger } from '@/lib/logger';

import type { RealtimeConnection, RealtimeHandlers } from '../types';

export interface WebSocketRealtimeOptions {
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
  /**
   * Supabase access token for the backend (sent as ?token=, since WebSockets
   * cannot carry headers). Read on every connect, so a refreshed token is used
   * after the backend closes an expired one with code 4401.
   */
  getToken?: () => Promise<string | null>;
  /** Injected for tests. */
  WebSocketImpl?: typeof WebSocket;
  random?: () => number;
}

export function createWebSocketRealtime(
  url: string,
  handlers: RealtimeHandlers,
  opts: WebSocketRealtimeOptions = {},
): RealtimeConnection {
  const { pingIntervalMs = 25_000, pongTimeoutMs = 10_000, WebSocketImpl = WebSocket, random, getToken } = opts;

  let socket: WebSocket | null = null;
  let wanted = false;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pongTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped by stop(): a token lookup that resolves after stop() is ignored. */
  let generation = 0;
  let awaitingToken = false;

  const clearTimers = () => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pingTimer) clearInterval(pingTimer);
    if (pongTimer) clearTimeout(pongTimer);
    reconnectTimer = pingTimer = pongTimer = null;
  };

  const teardownSocket = () => {
    if (!socket) return;
    const s = socket;
    socket = null;
    s.onopen = s.onmessage = s.onerror = s.onclose = null;
    try {
      s.close(1000, 'client closing');
    } catch {
      /* already closed */
    }
  };

  const scheduleReconnect = () => {
    if (!wanted || reconnectTimer) return;
    const delay = backoffDelay(attempt++, { baseMs: 1_000, maxMs: 30_000, random });
    logger.info('ws', `reconnecting in ${delay}ms (attempt ${attempt})`);
    handlers.onState('connecting');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const onDead = (why: string) => {
    logger.warn('ws', `connection lost: ${why}`);
    clearTimers();
    teardownSocket();
    handlers.onState('closed');
    scheduleReconnect();
  };

  const connect = () => {
    if (!wanted || socket || awaitingToken) return;
    handlers.onState('connecting');
    if (!getToken) return open(url);
    const gen = generation;
    awaitingToken = true;
    getToken()
      .catch(() => null)
      .then((token) => {
        awaitingToken = false;
        if (gen !== generation || !wanted || socket) return;
        open(token ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : url);
      });
  };

  const open = (target: string) => {
    let s: WebSocket;
    try {
      s = new WebSocketImpl(target);
    } catch (e) {
      onDead(`constructor threw: ${String(e)}`);
      return;
    }
    socket = s;

    s.onopen = () => {
      if (!wanted) return teardownSocket();
      attempt = 0;
      handlers.onState('open');
      pingTimer = setInterval(() => {
        if (s.readyState !== 1) return;
        s.send('ping');
        if (!pongTimer) pongTimer = setTimeout(() => onDead('pong timeout'), pongTimeoutMs);
      }, pingIntervalMs);
    };

    s.onmessage = (ev: MessageEvent) => {
      // Any traffic proves the socket is alive.
      if (pongTimer) {
        clearTimeout(pongTimer);
        pongTimer = null;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(String(ev.data));
      } catch {
        logger.warn('ws', 'dropped non-JSON frame');
        return;
      }
      const parsed = RealtimeMessageSchema.safeParse(raw);
      if (!parsed.success) {
        logger.debug('ws', 'ignored unknown message', raw);
        return;
      }
      handlers.onMessage(parsed.data);
    };

    s.onerror = () => {
      // onclose always follows; reconnect is handled there.
      logger.debug('ws', 'socket error');
    };

    // 4401 = token missing or expired: the next connect reads a fresh token.
    s.onclose = (ev: CloseEvent) => onDead(ev.code === 4401 ? 'unauthorized (4401)' : `closed (${ev.code})`);
  };

  return {
    start() {
      if (wanted) return;
      wanted = true;
      attempt = 0;
      connect();
    },
    stop(reason) {
      wanted = false;
      generation += 1;
      awaitingToken = false;
      clearTimers();
      teardownSocket();
      handlers.onState(reason === 'unmount' ? 'closed' : 'paused');
    },
  };
}
