/**
 * One machine's day as a strip: working (teal), idling with power on (amber),
 * off (empty). Time runs left to right across a fixed 24 hours, so strips
 * stacked under each other line up and show who stopped when.
 */
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

import { DAY, stateOf, type HistoryPoint } from '@/domain/history';

import { useTheme } from '../theme';

export function StateStrip({
  points,
  reference,
  dayStart,
  bucketMs,
  height = 14,
}: {
  points: HistoryPoint[];
  reference: number;
  dayStart: number;
  bucketMs: number;
  height?: number;
}) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const x = (time: number) => (Math.max(0, Math.min(DAY, time - dayStart)) / DAY) * width;

  // Merge neighbouring buckets in the same state into one block.
  const blocks: { from: number; to: number; state: 'running' | 'idle' }[] = [];
  for (const p of points) {
    const state = stateOf(p.kw, reference);
    if (state === 'off') continue;
    const last = blocks[blocks.length - 1];
    if (last && last.state === state && p.t <= last.to) last.to = p.t + bucketMs;
    else blocks.push({ from: p.t, to: p.t + bucketMs, state });
  }

  return (
    <View aria-hidden style={{ height }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width ? (
        <Svg width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} rx={3} fill={t.c.surfacePressed} />
          {blocks.map((b) => (
            <Rect
              key={b.from}
              x={x(b.from)}
              y={0}
              width={Math.max(0.5, x(b.to) - x(b.from))}
              height={height}
              fill={b.state === 'running' ? t.c.accent : t.c.warn}
              fillOpacity={b.state === 'running' ? 0.9 : 0.7}
            />
          ))}
          {[6, 14, 22].map((h) => (
            <Line
              key={h}
              x1={(width * h) / 24}
              x2={(width * h) / 24}
              y1={0}
              y2={height}
              stroke={t.c.bg}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
