/** Home screen filters: which day, and which machine. */
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DAY } from '@/domain/history';

import { AppText, tap } from '@/ui/primitives';
import { font, radius, space, useTheme } from '@/ui/theme';

/** The last seven days, oldest on the left, today on the right. */
export function DayStrip({
  todayStart,
  offset,
  onChange,
}: {
  todayStart: number;
  /** Days back from today. */
  offset: number;
  onChange: (offset: number) => void;
}) {
  const t = useTheme();
  return (
    <View style={styles.days} accessibilityRole="tablist" accessibilityLabel="Day">
      {[6, 5, 4, 3, 2, 1, 0].map((back) => {
        const date = new Date(todayStart - back * DAY);
        const selected = back === offset;
        return (
          <Pressable
            key={back}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            onPress={() => {
              tap();
              onChange(back);
            }}
            style={[styles.day, { backgroundColor: selected ? t.c.accent : t.c.surface }]}>
            <AppText variant="caption" style={{ color: selected ? t.c.accentText : t.c.textFaint, fontSize: 11 }}>
              {date.toLocaleDateString(undefined, { weekday: 'short' })}
            </AppText>
            <AppText style={{ fontFamily: font.semibold, fontSize: 18, color: selected ? t.c.accentText : t.c.text }}>
              {date.getDate()}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const t = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={styles.scroller}
      contentContainerStyle={styles.chips}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
            onPress={() => {
              tap();
              onChange(o.value);
            }}
            style={[styles.chip, { backgroundColor: selected ? t.c.text : t.c.surface }]}>
            <AppText variant="label" style={{ color: selected ? t.c.bg : t.c.textMuted }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', paddingVertical: space.sm, borderRadius: radius.md, minHeight: 52 },
  scroller: { flexGrow: 0, marginHorizontal: -space.lg },
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  chip: { borderRadius: radius.pill, paddingHorizontal: space.lg, minHeight: 36, justifyContent: 'center' },
});
