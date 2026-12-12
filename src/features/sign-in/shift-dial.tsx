/**
 * A 24-hour clock of a plant's day: one bar per half hour, longer when more
 * machines work, amber at the breaks and dim for the hours still to come. The
 * bars sweep in once, the marker sits at the real time, and the middle names
 * the shift that is running now.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { useNow } from '@/lib/use-now';
import { useReducedMotion } from '@/ui/a11y';
import { AppText } from '@/ui/primitives';
import { font, useTheme } from '@/ui/theme';

const BARS = 48;
const SWEEP_MS = 1100;

/** Typical shape of a three-shift day, 0 to 1. */
function levelAt(hour: number): { level: number; pause: boolean } {
  const pause = [10, 13, 18].some((h) => hour >= h && hour < h + 0.5);
  if (pause) return { level: 0.35, pause: true };
  const wobble = 0.12 * Math.sin(hour * 2.3) + 0.06 * Math.sin(hour * 5.1);
  if (hour >= 6 && hour < 22) return { level: 0.82 + wobble, pause: false };
  return { level: 0.42 + wobble, pause: false };
}

const shiftAt = (hour: number) => (hour >= 6 && hour < 14 ? 'A' : hour >= 14 && hour < 22 ? 'B' : 'C');

export function ShiftDial({ size = 220 }: { size?: number }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const now = useNow();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frame = 0;
    let start: number | null = null;
    const step = (time: number) => {
      start ??= time;
      const k = reduced ? 1 : Math.min(1, (time - start) / SWEEP_MS);
      setProgress(1 - (1 - k) ** 3);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  const date = new Date(now);
  const hour = date.getHours() + date.getMinutes() / 60;
  const c = size / 2;
  const inner = size * 0.3;
  const reach = size * 0.19;
  const at = (h: number, r: number) => {
    const angle = (h / 24) * 2 * Math.PI - Math.PI / 2;
    return { x: c + r * Math.cos(angle), y: c + r * Math.sin(angle) };
  };
  const marker = at(hour, inner - 8);

  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={inner - 8} stroke={t.c.surfacePressed} strokeWidth={1.5} fill="none" />
        {Array.from({ length: BARS }, (_, i) => {
          const h = i / 2 + 0.25;
          const grow = Math.max(0, Math.min(1, progress * BARS - i + 1));
          if (!grow) return null;
          const { level, pause } = levelAt(h);
          const from = at(h, inner);
          const to = at(h, inner + reach * level * grow);
          return (
            <Line
              key={i}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={pause ? t.c.warn : t.c.accent}
              strokeOpacity={h <= hour ? 1 : 0.28}
              strokeWidth={size * 0.025}
              strokeLinecap="round"
            />
          );
        })}
        <Circle cx={marker.x} cy={marker.y} r={5} fill={t.c.text} opacity={progress} />
      </Svg>
      <View style={styles.center}>
        <AppText style={{ fontFamily: font.semibold, fontSize: size * 0.15, lineHeight: size * 0.18 }}>
          {shiftAt(hour)}
        </AppText>
        <AppText variant="caption" tone="faint" style={{ fontSize: Math.max(11, size * 0.052) }}>
          shift now
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
