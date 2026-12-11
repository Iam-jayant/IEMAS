/**
 * First-run onboarding: three pages, each illustrated with the product's own
 * components (no stock art), then sign-in. Shown once per install.
 */
import { useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatPower } from '@/lib/format';
import { setPreferences } from '@/state/preferences';
import { useReducedMotion } from '@/ui/a11y';
import { BrandMark } from '@/ui/boot-screen';
import { LineChart } from '@/ui/line-chart';
import { AppText, Button, Dot, Group, ListRow, LiveDot, Row } from '@/ui/primitives';
import { hairline, radius, space, useTheme } from '@/ui/theme';

function sampleTrace() {
  // A plausible day: quiet night, two shifts with a lunch dip, evening ramp-down.
  const start = Date.now() - 24 * 3_600_000;
  return Array.from({ length: 97 }, (_, i) => {
    const h = (i / 4 + 23) % 24;
    const shift = h >= 6 && h < 22 ? (Math.abs(h - 12.75) < 0.5 || Math.abs(h - 18.75) < 0.5 ? 0.55 : 0.92) : 0.12;
    return { t: start + i * 15 * 60_000, v: 300 + 820 * shift + 30 * Math.sin(i / 3) };
  });
}

function LivePage() {
  const points = useMemo(() => sampleTrace(), []);
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ gap: space.sm }}>
        <LiveDot />
        <AppText variant="caption" tone="faint">
          Plant load · 6 meters reporting
        </AppText>
      </Row>
      <Row style={{ alignItems: 'baseline', gap: space.sm }}>
        <AppText variant="hero">1.07</AppText>
        <AppText variant="display" tone="faint" style={{ fontSize: 24 }}>
          MW
        </AppText>
      </Row>
      <LineChart points={points} height={140} format={formatPower} label="Example plant load" live />
    </View>
  );
}

function AlertsPage() {
  const t = useTheme();
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.notification, { backgroundColor: t.c.surfaceRaised, borderColor: t.c.border }]}>
        <Row style={{ gap: space.sm }}>
          <BrandMark size={20} />
          <AppText variant="caption" tone="faint" style={{ flex: 1 }}>
            LEM · now
          </AppText>
        </Row>
        <AppText variant="label">High power · PMCC-01 Main Incomer</AppText>
        <AppText variant="caption" tone="muted">
          612 kW, limit 560 kW
        </AppText>
      </View>
      <Group>
        <ListRow
          left={<Dot tone="critical" />}
          title="High power draw"
          subtitle="PMCC-01 Main Incomer"
          right={
            <AppText variant="monoLarge" tone="critical">
              612 kW
            </AppText>
          }
        />
        <ListRow
          left={<Dot tone="warn" />}
          title="Low power factor"
          subtitle="Robotic Welding Cell"
          right={
            <AppText variant="monoLarge" tone="warn">
              PF 0.64
            </AppText>
          }
        />
      </Group>
    </View>
  );
}

function OfflinePage() {
  const t = useTheme();
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.strip, { borderColor: t.c.border }]}>
        <Dot tone="warn" size={6} />
        <AppText variant="mono" tone="warn" style={{ fontSize: 12 }}>
          Offline · showing saved data
        </AppText>
      </View>
      <Group>
        <ListRow
          left={<Dot tone="ok" />}
          title="Paint Shop Curing Oven"
          subtitle="Paint Shop, Bay 2"
          right={<AppText variant="monoLarge">138 kW</AppText>}
        />
        <ListRow
          left={<Dot tone="critical" />}
          title="Assembly Line 2"
          subtitle={
            <AppText variant="caption" tone="critical">
              Silent 47 min
            </AppText>
          }
          right={
            <AppText variant="monoLarge" tone="faint">
              —
            </AppText>
          }
        />
      </Group>
    </View>
  );
}

const PAGES = [
  {
    title: 'Every meter, live',
    body: 'Plant load, power factor and each meter’s trace, updating as the gateways report.',
    Visual: LivePage,
  },
  {
    title: 'Alerts that find you',
    body: 'Know the moment a meter crosses its power or power factor limit, even with the app closed.',
    Visual: AlertsPage,
  },
  {
    title: 'Made for the shop floor',
    body: 'Readable in bright light and with gloves on. What you opened stays available without signal.',
    Visual: OfflinePage,
  },
];

export default function OnboardingScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const last = index === PAGES.length - 1;
  const pageWidth = Math.min(width, 560);

  const finish = () => setPreferences({ onboardingDone: true });
  const go = (i: number) => {
    scroll.current?.scrollTo({ x: i * pageWidth, animated: !reduced });
    setIndex(i);
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / pageWidth));

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.c.bg }]}>
      <View style={[styles.top, { width: pageWidth }]}>
        <Row style={{ gap: space.sm }}>
          <LiveDot />
          <AppText variant="heading">LEM</AppText>
        </Row>
        {!last ? <Button variant="ghost" compact label="Skip" onPress={finish} /> : <View style={{ height: 44 }} />}
      </View>

      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={{ width: pageWidth, flexGrow: 0, flex: 1 }}>
        {PAGES.map(({ title, body, Visual }, i) => (
          <View
            key={title}
            style={[styles.page, { width: pageWidth }]}
            accessibilityElementsHidden={i !== index}
            importantForAccessibility={i === index ? 'yes' : 'no-hide-descendants'}>
            <View style={styles.visual} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Visual />
            </View>
            <View style={{ gap: space.md }}>
              <AppText variant="display" accessibilityRole="header">
                {title}
              </AppText>
              <AppText tone="muted">{body}</AppText>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.bottom, { width: pageWidth }]}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, justifyContent: 'center' }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Page ${index + 1} of ${PAGES.length}`}>
          {PAGES.map((p, i) => (
            <View
              key={p.title}
              style={[
                styles.pip,
                { backgroundColor: i === index ? t.c.accent : t.c.border, width: i === index ? 20 : 6 },
              ]}
            />
          ))}
        </View>
        <Button label={last ? 'Get started' : 'Next'} onPress={() => (last ? finish() : go(index + 1))} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
  },
  page: { paddingHorizontal: space.xl, justifyContent: 'center', gap: space.xxl },
  visual: { minHeight: 240, justifyContent: 'center' },
  bottom: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.xl },
  pip: { height: 6, borderRadius: 3 },
  notification: { borderRadius: radius.xl, borderWidth: hairline, padding: space.lg, gap: space.xs },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: hairline,
  },
});
