/**
 * Instrument-style trace chart (see docs/adr/0005-charts.md).
 *
 * - Monotone cubic curve (Fritsch–Carlson): smooth, but never overshoots, so it
 *   never draws a value the meter did not report.
 * - One accent: the trace. Grid, axis labels and threshold stay quiet; the
 *   threshold is a dashed line in the critical colour.
 * - The last point gets the live dot when the series is streaming.
 * - Text summary for screen readers.
 */
import { useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { downsample } from '@/domain/rules';
import { formatTime } from '@/lib/format';

import { speak } from './a11y';
import { useScrub } from './charts/use-scrub';
import { font, useTheme } from './theme';

export interface ChartPoint {
  t: number;
  v: number;
}

/** Fritsch–Carlson monotone cubic interpolation → SVG path. Exported for tests. */
export function monotonePath(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n === 0) return '';
  if (n === 1) return `M${xs[0]},${ys[0]}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(xs[i + 1] - xs[i] || 1e-6);
    m.push((ys[i + 1] - ys[i]) / dx[i]);
  }
  const tan: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) tan.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  tan.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tan[i] = 0;
      tan[i + 1] = 0;
      continue;
    }
    const a = tan[i] / m[i];
    const b = tan[i + 1] / m[i];
    const h = a * a + b * b;
    if (h > 9) {
      const s = 3 / Math.sqrt(h);
      tan[i] = s * a * m[i];
      tan[i + 1] = s * b * m[i];
    }
  }
  let d = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const c1x = xs[i] + dx[i] / 3;
    const c1y = ys[i] + (tan[i] * dx[i]) / 3;
    const c2x = xs[i + 1] - dx[i] / 3;
    const c2y = ys[i + 1] - (tan[i + 1] * dx[i]) / 3;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
  }
  return d;
}

const AXIS_W = 44; // right gutter for y labels
const LABEL_H = 20; // bottom gutter for time labels

export function LineChart({
  points,
  height = 180,
  threshold,
  color,
  format,
  label,
  live,
  zero,
  formatTick = (ms) => formatTime(new Date(ms).toISOString()),
}: {
  points: ChartPoint[];
  height?: number;
  threshold?: number | null;
  color?: string;
  format: (v: number) => string;
  /** Used for the accessibility summary, e.g. "Active power". */
  label: string;
  /** Draw the live dot at the last point. */
  live?: boolean;
  /** Start the value axis at zero (power, current), so the area is honest. */
  zero?: boolean;
  formatTick?: (ms: number) => string;
}) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const stroke = color ?? t.c.accent;
  const plotW = Math.max(0, width - AXIS_W);
  const plotH = height - LABEL_H;
  const padTop = 10;
  const padBottom = 6;

  const geo = useMemo(() => {
    if (plotW === 0 || points.length === 0) return null;
    const pts = downsample(points, Math.max(2, Math.floor(plotW / 3)));
    let min = Infinity;
    let max = -Infinity;
    for (const p of pts) {
      if (p.v < min) min = p.v;
      if (p.v > max) max = p.v;
    }
    if (threshold != null) {
      min = Math.min(min, threshold);
      max = Math.max(max, threshold);
    }
    // Flat series (meter idle): give it headroom so it is not drawn on the edge.
    if (max - min < 1e-6) {
      max += 1;
      min = Math.max(0, min - 1);
    }
    if (zero) min = 0;
    const span = max - min;
    if (!zero) min -= span * 0.06;
    max += span * 0.06;
    const t0 = pts[0].t;
    const t1 = pts[pts.length - 1].t || t0 + 1;
    const x = (time: number) => (t1 === t0 ? plotW / 2 : ((time - t0) / (t1 - t0)) * plotW);
    const y = (v: number) => padTop + (1 - (v - min) / (max - min)) * (plotH - padTop - padBottom);
    const xs = pts.map((p) => x(p.t));
    const ys = pts.map((p) => y(p.v));
    const line = monotonePath(xs, ys);
    const area = `${line} L${xs[xs.length - 1].toFixed(1)},${plotH} L${xs[0].toFixed(1)},${plotH} Z`;
    return { line, area, xs, ys, pts, last: { x: xs[xs.length - 1], y: ys[ys.length - 1] }, min, max, y, t0, t1 };
  }, [points, plotW, plotH, threshold, zero]);

  const { x: scrubX, handlers } = useScrub(plotW);
  let picked: number | null = null;
  if (geo && scrubX != null) {
    picked = 0;
    for (let i = 1; i < geo.xs.length; i++) {
      if (Math.abs(geo.xs[i] - scrubX) < Math.abs(geo.xs[picked] - scrubX)) picked = i;
    }
  }

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  const summary = useMemo(() => {
    if (!points.length) return `${label}: no data`;
    const vals = points.map((p) => p.v);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return `${label} chart. Latest ${format(vals[vals.length - 1])}. Range ${format(lo)} to ${format(hi)}.`;
  }, [points, label, format]);

  const labelStyle = { fontFamily: font.mono, fontSize: 10 };

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={speak(summary)}>
      <View onLayout={onLayout} style={{ height }} {...handlers}>
        {geo ? (
          <Svg width={width} height={height} style={{ pointerEvents: 'none' }}>
            <Defs>
              <LinearGradient id="trace" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={stroke} stopOpacity={0.22} />
                <Stop offset="1" stopColor={stroke} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {[0, 0.5, 1].map((f) => {
              const yy = padTop + f * (plotH - padTop - padBottom);
              return <Line key={f} x1={0} x2={plotW} y1={yy} y2={yy} stroke={t.c.chartGrid} strokeWidth={1} />;
            })}
            {[0, 0.5, 1].map((f) => {
              const yy = padTop + f * (plotH - padTop - padBottom);
              const v = geo.max - f * (geo.max - geo.min);
              return (
                <SvgText key={`l${f}`} x={width - 2} y={yy + 3} fill={t.c.textFaint} textAnchor="end" {...labelStyle}>
                  {format(v).replace(/\s/g, ' ')}
                </SvgText>
              );
            })}
            <Path d={geo.area} fill="url(#trace)" />
            {threshold != null ? (
              <Line
                x1={0}
                x2={plotW}
                y1={geo.y(threshold)}
                y2={geo.y(threshold)}
                stroke={t.c.critical}
                strokeOpacity={0.7}
                strokeDasharray="4 4"
                strokeWidth={1}
              />
            ) : null}
            <Path
              d={geo.line}
              stroke={stroke}
              strokeWidth={2}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {live ? (
              <>
                <Circle cx={geo.last.x} cy={geo.last.y} r={7} fill={stroke} fillOpacity={0.18} />
                <Circle cx={geo.last.x} cy={geo.last.y} r={3.5} fill={stroke} />
              </>
            ) : (
              <Circle cx={geo.last.x} cy={geo.last.y} r={3} fill={stroke} />
            )}
            {geo && picked != null ? (
              <>
                <Line x1={geo.xs[picked]} x2={geo.xs[picked]} y1={0} y2={plotH} stroke={t.c.text} strokeOpacity={0.5} />
                <Circle cx={geo.xs[picked]} cy={geo.ys[picked]} r={4} fill={t.c.text} />
                <SvgText
                  x={Math.max(56, Math.min(plotW - 56, geo.xs[picked]))}
                  y={9}
                  fill={t.c.text}
                  textAnchor="middle"
                  {...labelStyle}>
                  {`${formatTick(geo.pts[picked].t)}  ${format(geo.pts[picked].v)}`}
                </SvgText>
              </>
            ) : null}
            <SvgText x={0} y={height - 4} fill={t.c.textFaint} {...labelStyle}>
              {formatTick(geo.t0)}
            </SvgText>
            <SvgText x={plotW / 2} y={height - 4} fill={t.c.textFaint} textAnchor="middle" {...labelStyle}>
              {formatTick((geo.t0 + geo.t1) / 2)}
            </SvgText>
            <SvgText x={plotW} y={height - 4} fill={t.c.textFaint} textAnchor="end" {...labelStyle}>
              {live ? 'now' : formatTick(geo.t1)}
            </SvgText>
          </Svg>
        ) : null}
      </View>
    </View>
  );
}
