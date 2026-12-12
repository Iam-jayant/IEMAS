/**
 * Energy per hour (or per day), split into the part spent working and the part
 * spent idling with power on. Press or drag to read one bar.
 */
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { formatEnergy } from '@/lib/format';

import { speak } from '../a11y';
import { AppText, Row } from '../primitives';
import { font, space, useTheme } from '../theme';
import { useScrub } from './use-scrub';

export interface EnergyBar {
  key: number;
  label: string;
  working: number;
  idle: number;
}

const H = 112;
const BOTTOM = 16;

export function EnergyBars({ bars }: { bars: EnergyBar[] }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const { x, handlers } = useScrub(width);
  const max = Math.max(0.001, ...bars.map((b) => b.working + b.idle));
  const slot = bars.length ? width / bars.length : 0;
  const active = x == null || !slot ? null : bars[Math.min(bars.length - 1, Math.floor(x / slot))];
  const working = active ? active.working : bars.reduce((s, b) => s + b.working, 0);
  const idle = active ? active.idle : bars.reduce((s, b) => s + b.idle, 0);
  const every = Math.ceil(bars.length / 5);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={speak(`Energy. ${formatEnergy(working)} working, ${formatEnergy(idle)} idle.`)}
      style={{ gap: space.sm }}>
      <AppText variant="caption" tone="muted">
        {active ? active.label : 'Total'}
      </AppText>
      <Row style={{ gap: space.lg }}>
        <AppText variant="mono" tone="accent">
          {formatEnergy(working)} working
        </AppText>
        <AppText variant="mono" tone="warn">
          {formatEnergy(idle)} idle
        </AppText>
      </Row>
      <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ height: H }} {...handlers}>
        {width ? (
          <Svg width={width} height={H} style={styles.passThrough}>
            {bars.map((b, i) => {
              const wh = (b.working / max) * (H - BOTTOM);
              const ih = (b.idle / max) * (H - BOTTOM);
              const bw = Math.max(1, slot - 2);
              const dim = active && active.key !== b.key ? 0.35 : 1;
              return (
                <Fragment key={b.key}>
                  <Rect x={i * slot + 1} y={H - BOTTOM - wh} width={bw} height={wh} fill={t.c.accent} opacity={dim} />
                  <Rect
                    x={i * slot + 1}
                    y={H - BOTTOM - wh - ih}
                    width={bw}
                    height={ih}
                    fill={t.c.warn}
                    opacity={dim}
                  />
                </Fragment>
              );
            })}
            <Line x1={0} x2={width} y1={H - BOTTOM} y2={H - BOTTOM} stroke={t.c.border} />
            {bars.map((b, i) =>
              i % every === 0 ? (
                <SvgText
                  key={b.key}
                  x={i * slot + 1}
                  y={H - 3}
                  fill={t.c.textFaint}
                  fontSize={10}
                  fontFamily={font.mono}>
                  {b.label}
                </SvgText>
              ) : null,
            )}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  passThrough: { pointerEvents: 'none' },
});
