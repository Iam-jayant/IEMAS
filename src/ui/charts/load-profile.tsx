/**
 * The plant's day, midnight to midnight: today's load filled, yesterday as a
 * grey line behind it, shift changes marked. The time axis never rescales as
 * the day goes on, and the value axis starts at zero so the area is honest.
 * Press or drag to read any time of day.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { DAY } from '@/domain/history';
import { formatPower, formatTime } from '@/lib/format';

import { speak } from '../a11y';
import { AppText, Row } from '../primitives';
import { font, space, useTheme } from '../theme';
import { useScrub } from './use-scrub';

type Point = { t: number; v: number };

const H = 168;
const TOP = 8;
const BOTTOM = 18;

/** Round the axis up to a 1 / 2 / 2.5 / 5 step so labels are readable. */
export function niceMax(v: number): number {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? 10 * p;
}

const clock = (ms: number) => formatTime(new Date(ms).toISOString());

function nearest(points: Point[], time: number): Point | undefined {
  let best: Point | undefined;
  for (const p of points) if (!best || Math.abs(p.t - time) < Math.abs(best.t - time)) best = p;
  return best;
}

export function LoadProfile({
  today,
  yesterday,
  dayStart,
  bucketMs,
}: {
  today: Point[];
  /** Already shifted forward by 24 h. */
  yesterday: Point[];
  dayStart: number;
  bucketMs: number;
}) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const { x: scrubX, handlers } = useScrub(width);

  const max = niceMax(Math.max(0, ...today.map((p) => p.v), ...yesterday.map((p) => p.v)) * 1.05);
  const x = (time: number) => ((time - dayStart + bucketMs / 2) / DAY) * width;
  const y = (v: number) => TOP + (1 - v / max) * (H - TOP - BOTTOM);
  const base = y(0);
  const line = (pts: Point[]) =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');

  const latest = today[today.length - 1];
  const readTime = scrubX == null ? latest?.t : dayStart + (scrubX / Math.max(1, width)) * DAY - bucketMs / 2;
  const at = readTime == null ? undefined : nearest(today, readTime);
  const shown = at && readTime != null && Math.abs(at.t - readTime) <= bucketMs ? at : undefined;
  const then = readTime == null ? undefined : nearest(yesterday, readTime);
  let peak: Point | undefined;
  for (const p of today) if (!peak || p.v > peak.v) peak = p;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={speak(
        `Plant load today. ${latest ? `Latest ${formatPower(latest.v)}.` : 'No data.'} ${peak ? `Peak ${formatPower(peak.v)} at ${clock(peak.t)}.` : ''}`,
      )}
      style={{ gap: space.sm }}>
      <Row style={styles.readout}>
        <AppText variant="caption" tone="muted">
          {scrubX == null || readTime == null ? 'Latest' : clock(readTime)}
          {'  '}
          <AppText variant="monoLarge">{shown ? formatPower(shown.v) : '—'}</AppText>
        </AppText>
        <AppText variant="caption" tone="faint">
          {then ? `Yesterday ${formatPower(then.v)}` : ''}
        </AppText>
      </Row>
      <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ height: H }} {...handlers}>
        {width ? (
          <Svg width={width} height={H} style={styles.passThrough}>
            <Defs>
              <LinearGradient id="day" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={t.c.accent} stopOpacity={0.35} />
                <Stop offset="1" stopColor={t.c.accent} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            {/* Night shift shading: 00–06 and 22–24 */}
            <Rect x={0} y={TOP} width={width / 4} height={base - TOP} fill={t.c.border} fillOpacity={0.4} />
            <Rect
              x={(width * 22) / 24}
              y={TOP}
              width={width / 12}
              height={base - TOP}
              fill={t.c.border}
              fillOpacity={0.4}
            />
            {[0.5, 1].map((f) => (
              <Line key={f} x1={0} x2={width} y1={y(max * f)} y2={y(max * f)} stroke={t.c.chartGrid} strokeWidth={1} />
            ))}
            <Line
              x1={(width * 14) / 24}
              x2={(width * 14) / 24}
              y1={TOP}
              y2={base}
              stroke={t.c.border}
              strokeWidth={1}
            />
            <Line x1={0} x2={width} y1={base} y2={base} stroke={t.c.border} strokeWidth={1} />
            {yesterday.length > 1 ? (
              <Path d={line(yesterday)} stroke={t.c.textFaint} strokeOpacity={0.55} strokeWidth={1} fill="none" />
            ) : null}
            {today.length > 1 ? (
              <>
                <Path d={`${line(today)}L${x(latest.t)},${base}L${x(today[0].t)},${base}Z`} fill="url(#day)" />
                <Path d={line(today)} stroke={t.c.accent} strokeWidth={1.75} fill="none" strokeLinejoin="round" />
              </>
            ) : null}
            {scrubX != null ? (
              <Line x1={scrubX} x2={scrubX} y1={TOP} y2={base} stroke={t.c.text} strokeOpacity={0.5} />
            ) : null}
            {shown ? <Circle cx={x(shown.t)} cy={y(shown.v)} r={4} fill={t.c.accent} /> : null}
            {[0.5, 1].map((f) => (
              <SvgText key={f} x={2} y={y(max * f) + 11} fill={t.c.textFaint} fontSize={10} fontFamily={font.mono}>
                {formatPower(max * f)}
              </SvgText>
            ))}
            {[0, 6, 14, 22, 24].map((h) => (
              <SvgText
                key={h}
                x={(width * h) / 24}
                y={H - 4}
                fill={t.c.textFaint}
                fontSize={10}
                fontFamily={font.mono}
                textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>
                {String(h).padStart(2, '0')}
              </SvgText>
            ))}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { justifyContent: 'space-between', alignItems: 'baseline', minHeight: 24 },
  passThrough: { pointerEvents: 'none' },
});
