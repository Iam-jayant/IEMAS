/**
 * Design tokens, taken from the IEMAS web dashboard (frontend/app/globals.css)
 * so the phone and the control-room screen read as one product:
 *
 *   graphite #161618 background · slate text ramp · teal #34D399 brand accent
 *   amber = warning · red = critical · Space Grotesk / Inter / JetBrains Mono
 *
 * Rules: surfaces stay neutral; teal marks the primary action, the selection,
 * live data and the main chart line, nothing else. Status colours appear only
 * as small dots or on the one figure that is out of range.
 */
import { Platform, useColorScheme } from 'react-native';

import { usePreferences } from '@/state/preferences';

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceRaised: string;
  /** Pressed / selected row. */
  surfacePressed: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  /** Text on an accent fill. */
  accentText: string;
  /** Accent used as ink on the current surface (links, selected tab). */
  accentInk: string;
  accentWash: string;
  ok: string;
  warn: string;
  critical: string;
  info: string;
  chartGrid: string;
  okBg: string;
  warnBg: string;
  criticalBg: string;
  infoBg: string;
}

const dark: ThemeColors = {
  bg: '#161618',
  surface: '#1C1C1F', // rgba(255,255,255,.04) over bg, made opaque for native
  surfaceRaised: '#222226',
  surfacePressed: '#28282C',
  border: 'rgba(255,255,255,0.08)',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  textFaint: '#64748B',
  accent: '#34D399',
  accentText: '#052E22',
  accentInk: '#34D399',
  accentWash: 'rgba(52,211,153,0.12)',
  ok: '#34D399',
  warn: '#FBBF24',
  critical: '#F87171',
  info: '#94A3B8',
  chartGrid: 'rgba(255,255,255,0.06)',
  okBg: 'rgba(52,211,153,0.12)',
  warnBg: 'rgba(251,191,36,0.12)',
  criticalBg: 'rgba(248,113,113,0.12)',
  infoBg: 'rgba(148,163,184,0.12)',
};

const light: ThemeColors = {
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  surfacePressed: '#F1F5F9',
  border: 'rgba(15,23,42,0.10)',
  text: '#0F172A',
  textMuted: '#334155',
  textFaint: '#64748B',
  accent: '#0F766E', // teal-700: 5.4:1 with white text
  accentText: '#FFFFFF',
  accentInk: '#0D9488',
  accentWash: 'rgba(13,148,136,0.10)',
  ok: '#0D9488',
  warn: '#B45309',
  critical: '#E11D48',
  info: '#64748B',
  chartGrid: 'rgba(15,23,42,0.06)',
  okBg: 'rgba(13,148,136,0.10)',
  warnBg: 'rgba(217,119,6,0.10)',
  criticalBg: 'rgba(225,29,72,0.08)',
  infoBg: 'rgba(100,116,139,0.10)',
};

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 8, md: 10, lg: 14, xl: 18, pill: 999 } as const;

/**
 * Font families are loaded per weight (Android cannot synthesise weights for
 * custom fonts), so weight lives in the family name, not in fontWeight.
 */
export const font = {
  display: 'SpaceGrotesk_500Medium',
  displayRegular: 'SpaceGrotesk_400Regular',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

export const type = {
  hero: { fontFamily: font.display, fontSize: 52, lineHeight: 56, letterSpacing: -1.5 },
  display: { fontFamily: font.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.8 },
  title: { fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  heading: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: font.body, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  mono: { fontFamily: font.mono, fontSize: 13, lineHeight: 18 },
  monoLarge: { fontFamily: font.monoMedium, fontSize: 16, lineHeight: 22 },
} as const;

export const HIT = 44;

/** One easing, two durations, used across the app. */
export const motion = { fast: 140, enter: 220 } as const;

export type Scheme = 'light' | 'dark';

export interface Theme {
  scheme: Scheme;
  c: ThemeColors;
}

/**
 * High contrast: secondary text and hairlines get stronger so the UI reads in
 * bright shop-floor light, through safety glasses, or with low vision.
 * Accent and status colours are unchanged (they already pass 4.5:1).
 */
const darkHigh: ThemeColors = {
  ...dark,
  textMuted: '#CBD5E1',
  textFaint: '#A3B1C2',
  border: 'rgba(255,255,255,0.20)',
  chartGrid: 'rgba(255,255,255,0.14)',
  surface: '#1F1F23',
};
const lightHigh: ThemeColors = {
  ...light,
  textMuted: '#1E293B',
  textFaint: '#334155',
  border: 'rgba(15,23,42,0.28)',
  chartGrid: 'rgba(15,23,42,0.16)',
};

export function themeFor(scheme: Scheme, highContrast = false): Theme {
  const c = scheme === 'dark' ? (highContrast ? darkHigh : dark) : highContrast ? lightHigh : light;
  return { scheme, c };
}

export function useTheme(): Theme {
  const system = useColorScheme();
  const { theme, highContrast } = usePreferences();
  const scheme: Scheme = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  return themeFor(scheme, highContrast);
}

export type Tone = 'ok' | 'warn' | 'critical' | 'info' | 'muted';

export function toneColor(t: Theme, tone: Tone) {
  switch (tone) {
    case 'ok':
      return { fg: t.c.ok, bg: t.c.okBg };
    case 'warn':
      return { fg: t.c.warn, bg: t.c.warnBg };
    case 'critical':
      return { fg: t.c.critical, bg: t.c.criticalBg };
    case 'info':
      return { fg: t.c.info, bg: t.c.infoBg };
    default:
      return { fg: t.c.textFaint, bg: t.c.border };
  }
}

export const hairline = Platform.OS === 'web' ? 1 : 0.5;
