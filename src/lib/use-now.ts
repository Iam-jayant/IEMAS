import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Wall-clock that ticks every `intervalMs` and immediately on returning to the
 * foreground. Without this, "online" badges and "4 min ago" labels freeze at
 * the value computed on the last data change.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [intervalMs]);
  return now;
}
