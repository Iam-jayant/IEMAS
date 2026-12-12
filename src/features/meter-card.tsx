/**
 * A machine as a tile: a dial showing how much of its limit it is drawing,
 * the figure in the middle, and what it is doing in words.
 */
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { MachineState } from '@/domain/history';
import type { Meter, Reading } from '@/domain/models';
import { formatNumber, formatPf, formatRelative } from '@/lib/format';
import { speak } from '@/ui/a11y';
import { AppText, Row } from '@/ui/primitives';
import { font, radius, space, useTheme } from '@/ui/theme';

const SIZE = 92;
const STROKE = 9;
const R = (SIZE - STROKE) / 2;
const ROUND = 2 * Math.PI * R;
/** The dial covers 270 degrees, open at the bottom. */
const SWEEP = ROUND * 0.75;

export const STATE_WORD: Record<MachineState | 'silent', string> = {
  running: 'Working',
  idle: 'Idle',
  off: 'Off',
  silent: 'Silent',
};

export const MeterCard = memo(function MeterCard({
  meter,
  reading,
  state,
  limit,
  alerts,
  now,
}: {
  meter: Meter;
  reading?: Reading;
  state: MachineState | 'silent';
  /** High-power limit in kW; the dial is full at this value. */
  limit: number | null;
  alerts: number;
  now: number;
}) {
  const t = useTheme();
  const kw = state === 'silent' ? 0 : (reading?.active_power ?? 0);
  const load = limit && limit > 0 ? kw / limit : 0;
  const color =
    load > 1 ? t.c.critical : state === 'running' ? t.c.accent : state === 'idle' ? t.c.warn : t.c.textFaint;
  const sub =
    state === 'silent'
      ? reading
        ? `Silent ${formatRelative(reading.timestamp, now).replace(' ago', '')}`
        : 'No data yet'
      : STATE_WORD[state];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speak(
        `${meter.name}, ${sub}${state === 'silent' ? '' : `, ${formatNumber(kw, 1)} kilowatts, ${Math.round(load * 100)} percent of limit`}${alerts ? `, ${alerts} open alerts` : ''}`,
      )}
      onPress={() => router.push(`/meter/${encodeURIComponent(meter.meter_id)}`)}
      style={({ pressed }) => [styles.card, { backgroundColor: pressed ? t.c.surfacePressed : t.c.surface }]}>
      {alerts ? (
        <View style={[styles.badge, { backgroundColor: t.c.critical }]}>
          <AppText style={styles.badgeText}>{alerts}</AppText>
        </View>
      ) : null}
      <View style={styles.dial}>
        <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '135deg' }] }}>
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            stroke={t.c.surfacePressed}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${SWEEP} ${ROUND}`}
            fill="none"
          />
          {load > 0.01 ? (
            <Circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              stroke={color}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={`${SWEEP * Math.min(1, load)} ${ROUND}`}
              fill="none"
            />
          ) : null}
        </Svg>
        <View style={styles.center}>
          <AppText numeric style={{ fontFamily: font.semibold, fontSize: 20, lineHeight: 24 }}>
            {state === 'silent' ? '—' : formatNumber(kw, 1)}
          </AppText>
          <AppText variant="caption" tone="faint" style={{ fontSize: 11 }}>
            kW
          </AppText>
        </View>
      </View>
      <AppText variant="label" numberOfLines={2} style={styles.name}>
        {meter.name}
      </AppText>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText
          variant="caption"
          style={{ color: state === 'silent' ? t.c.critical : color, fontFamily: font.medium }}
          numberOfLines={1}>
          {sub}
        </AppText>
        <AppText variant="caption" tone="faint">
          PF {state === 'silent' || state === 'off' ? '—' : formatPf(reading?.power_factor)}
        </AppText>
      </Row>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: radius.xl, padding: space.md, gap: space.sm },
  dial: { alignSelf: 'center', width: SIZE, height: SIZE },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { minHeight: 40 },
  badge: {
    position: 'absolute',
    top: space.sm,
    right: space.sm,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  badgeText: { color: '#fff', fontFamily: font.semibold, fontSize: 11, lineHeight: 14 },
});
