/**
 * One icon set (lucide), one size, one stroke. Icons take the colour of their
 * text role and never get their own colours.
 */

import type { LucideIcon } from '@/ui/icons';

import { useTheme } from './theme';

export type IconTone = 'default' | 'muted' | 'faint' | 'accent' | 'critical' | 'warn' | 'onAccent';

export function Icon({ as: Glyph, tone = 'muted', size = 18 }: { as: LucideIcon; tone?: IconTone; size?: number }) {
  const t = useTheme();
  const color = {
    default: t.c.text,
    muted: t.c.textMuted,
    faint: t.c.textFaint,
    accent: t.c.accentInk,
    critical: t.c.critical,
    warn: t.c.warn,
    onAccent: t.c.accentText,
  }[tone];
  return <Glyph size={size} color={color} strokeWidth={1.5} />;
}
