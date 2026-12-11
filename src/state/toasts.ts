/**
 * In-app banner queue (new alerts while the app is open, mutation results).
 * External store so non-React code (realtime handler) can push to it.
 */
import { useSyncExternalStore } from 'react';

export type ToastTone = 'critical' | 'warning' | 'success' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string;
  /** Route to open when tapped. */
  href?: string;
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const MAX_VISIBLE = 2;
const TTL_MS = 5_000;

export function showToast(t: Omit<Toast, 'id'>): number {
  const id = nextId++;
  // Newest on top; cap the stack so an alert storm cannot cover the screen.
  toasts = [{ ...t, id }, ...toasts].slice(0, MAX_VISIBLE);
  emit();
  setTimeout(() => dismissToast(id), TTL_MS);
  return id;
}

export function dismissToast(id: number) {
  const before = toasts.length;
  toasts = toasts.filter((t) => t.id !== id);
  if (toasts.length !== before) emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => toasts;

export function useToasts(): Toast[] {
  return useSyncExternalStore(subscribe, get, get);
}
