/**
 * Display formatting. All numbers on screen go through here so units,
 * precision and "no data" handling are consistent.
 */
const DASH = '—';

function isNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** kW below 1000, MW above. Field engineers read "1.25 MW" faster than "1250.0 kW". */
export function formatPower(kw: number | null | undefined): string {
  if (!isNum(kw)) return DASH;
  if (Math.abs(kw) >= 1000) return `${(kw / 1000).toFixed(2)} MW`;
  if (Math.abs(kw) >= 100) return `${kw.toFixed(0)} kW`;
  return `${kw.toFixed(1)} kW`;
}

export function formatEnergy(kwh: number | null | undefined): string {
  if (!isNum(kwh)) return DASH;
  if (Math.abs(kwh) >= 1000) return `${(kwh / 1000).toFixed(2)} MWh`;
  if (Math.abs(kwh) >= 100) return `${kwh.toFixed(0)} kWh`;
  return `${kwh.toFixed(1)} kWh`;
}

export function formatNumber(v: number | null | undefined, digits = 1, unit = ''): string {
  if (!isNum(v)) return DASH;
  return `${v.toFixed(digits)}${unit ? ` ${unit}` : ''}`;
}

export function formatPf(pf: number | null | undefined): string {
  if (!isNum(pf)) return DASH;
  return Math.abs(pf).toFixed(2);
}

export function formatPct(v: number | null | undefined, digits = 1): string {
  if (!isNum(v)) return DASH;
  return `${v.toFixed(digits)}%`;
}

/** "just now", "4 min ago", "3 h ago", "2 d ago"; falls back to a date. */
export function formatRelative(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return DASH;
  const s = Math.round((now - t) / 1000);
  if (s < 0) return 'just now'; // device clock skew
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return formatDate(iso);
}

/** Local wall-clock time. Backend stores UTC; users think in plant time. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatUptime(seconds: number | null | undefined): string {
  if (!isNum(seconds)) return DASH;
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

/** WiFi RSSI in dBm to a human label. */
export function signalLabel(rssi: number | null | undefined): string {
  if (!isNum(rssi)) return DASH;
  if (rssi >= -55) return `Excellent (${rssi} dBm)`;
  if (rssi >= -67) return `Good (${rssi} dBm)`;
  if (rssi >= -75) return `Fair (${rssi} dBm)`;
  return `Weak (${rssi} dBm)`;
}

/** Rupees with Indian digit grouping, no paise: these are estimates. */
export function formatMoney(rupees: number | null | undefined): string {
  if (typeof rupees !== 'number' || !Number.isFinite(rupees)) return '—';
  return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}
