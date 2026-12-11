/**
 * Pure notification-payload → route mapping. Kept free of native imports so it
 * can be unit-tested without Expo native module mocks.
 */
export function routeFromNotification(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const alertId = (data as { alert_id?: unknown }).alert_id;
  const id = typeof alertId === 'number' ? alertId : typeof alertId === 'string' ? Number(alertId) : NaN;
  // Never navigate to an arbitrary URL from a payload; build the route ourselves.
  return Number.isInteger(id) && id > 0 ? `/alert/${id}` : null;
}
