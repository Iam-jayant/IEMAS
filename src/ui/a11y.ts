/**
 * Accessibility helpers. The app always honours the OS settings (Dynamic Type,
 * Reduce Motion, screen readers); these preferences only add on top.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { getPreferences, usePreferences } from '@/state/preferences';

export const TEXT_SCALE = { default: 1, large: 1.15, larger: 1.3 } as const;

export function useTextScale(): number {
  return TEXT_SCALE[usePreferences().textScale];
}

/** OS "Reduce motion" unless the user overrode it in the app. */
export function useReducedMotion(): boolean {
  const { reduceMotion } = usePreferences();
  const [os, setOs] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
      if (!query) return;
      const sync = () => setOs(query.matches);
      sync();
      query.addEventListener('change', sync);
      return () => query.removeEventListener('change', sync);
    }
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setOs(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOs);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduceMotion === 'on' ? true : reduceMotion === 'off' ? false : os;
}

const UNITS: [RegExp, string][] = [
  [/(\d)\s*MWh\b/g, '$1 megawatt hours'],
  [/(\d)\s*kWh\b/g, '$1 kilowatt hours'],
  [/(\d)\s*MW\b/g, '$1 megawatts'],
  [/(\d)\s*kW\b/g, '$1 kilowatts'],
  [/(\d)\s*kVAR\b/g, '$1 kilovolt-amps reactive'],
  [/(\d)\s*Hz\b/g, '$1 hertz'],
  [/(\d)\s*V\b/g, '$1 volts'],
  [/(\d)\s*A\b/g, '$1 amps'],
  [/(\d)\s*dBm\b/g, '$1 decibel-milliwatts'],
  [/\bPF\b/g, 'power factor'],
  [/(\d)\s*%/g, '$1 percent'],
  [/—/g, 'no value'],
];

/**
 * Screen-reader label. With "Spell out units" on, "612 kW, PF 0.85" is read
 * as "612 kilowatts, power factor 0.85". Pure function of the input + pref.
 */
export function speak(
  label: string | undefined,
  verbose: boolean = getPreferences().verboseLabels,
): string | undefined {
  if (!label || !verbose) return label;
  return UNITS.reduce((s, [re, rep]) => s.replace(re, rep), label);
}
