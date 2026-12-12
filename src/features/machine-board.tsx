/**
 * Every machine's day on one shared time axis: which are working right now,
 * which are idling with power on, and when each one stopped.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { referenceKw, stateOf, stateTotals, type HistoryPoint, type MachineState } from '@/domain/history';
import { formatPower } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { speak } from '@/ui/a11y';
import { StateStrip } from '@/ui/charts/state-strip';
import { AppText, Dot, Group, Row, Section } from '@/ui/primitives';
import { space, useTheme } from '@/ui/theme';

const WORD: Record<MachineState, string> = { running: 'working', idle: 'idle', off: 'off' };

export function MachineBoard({
  meterIds,
  nameOf,
  points,
  limits,
  dayStart,
  bucketMs,
}: {
  meterIds: string[];
  nameOf: Map<string, string>;
  /** Today's buckets for all meters. */
  points: HistoryPoint[];
  limits: Map<string, number | null>;
  dayStart: number;
  bucketMs: number;
}) {
  const t = useTheme();
  const now = useNow();
  const rows = meterIds
    .map((id) => {
      const mine = points.filter((p) => p.meterId === id);
      const reference = referenceKw(mine, limits.get(id));
      const last = mine[mine.length - 1];
      const state: MachineState = last && now - last.t < bucketMs * 2 ? stateOf(last.kw, reference) : 'off';
      const { hours } = stateTotals(mine, reference, bucketMs, now);
      return { id, mine, reference, kw: last?.kw ?? 0, state, hours };
    })
    .sort((a, b) => b.hours.running - a.hours.running);

  const count = (s: MachineState) => rows.filter((r) => r.state === s).length;

  return (
    <Section
      title={`Machines: ${count('running')} working, ${count('idle')} idle, ${count('off')} off`}
      footer="Today from 00 to 24. Teal is working, amber is powered but idle. Marks show shift changes.">
      <Group>
        {rows.map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={speak(
              `${nameOf.get(r.id) ?? r.id}, ${WORD[r.state]}, ${r.hours.running.toFixed(1)} hours working today`,
            )}
            onPress={() => router.push({ pathname: '/meter/[meterId]', params: { meterId: r.id } })}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.c.surfacePressed }]}>
            <Row style={styles.head}>
              <Row style={{ gap: space.sm, flexShrink: 1 }}>
                <Dot tone={r.state === 'running' ? 'ok' : r.state === 'idle' ? 'warn' : 'muted'} size={7} />
                <AppText variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {nameOf.get(r.id) ?? r.id}
                </AppText>
              </Row>
              <AppText variant="mono" tone={r.state === 'off' ? 'faint' : 'default'}>
                {r.state === 'off' ? 'Off' : formatPower(r.kw)}
              </AppText>
            </Row>
            <StateStrip points={r.mine} reference={r.reference} dayStart={dayStart} bucketMs={bucketMs} />
          </Pressable>
        ))}
      </Group>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  head: { justifyContent: 'space-between', gap: space.md },
});
