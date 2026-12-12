/**
 * First-run intro: three slides, then sign-in. Shown once per install.
 *
 * Deliberately not a horizontal ScrollView: the pages are stacked and slid
 * with a transform, so each one always fills exactly the space between the
 * header and the buttons on every phone, native or browser.
 */
import { useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ShiftDial } from '@/features/sign-in/shift-dial';
import { setPreferences } from '@/state/preferences';
import { useReducedMotion } from '@/ui/a11y';
import { BrandMark } from '@/ui/boot-screen';
import { Icon } from '@/ui/icon';
import { OctagonAlert, TriangleAlert } from '@/ui/icons';
import { AppText, Button, Row } from '@/ui/primitives';
import { radius, space, useTheme } from '@/ui/theme';

function AlertsArt() {
  const t = useTheme();
  const items = [
    { icon: OctagonAlert, tone: 'critical', name: 'VMC APC1050 25KW', line: '24.8 kW, 45% over the limit' },
    { icon: TriangleAlert, tone: 'warn', name: 'HMC KH63G 36 KVA', line: 'PF 0.79, 0.06 under the limit' },
  ] as const;
  return (
    <View style={styles.art}>
      {items.map((a) => (
        <View key={a.name} style={[styles.sample, { backgroundColor: t.c.surface }]}>
          <Icon as={a.icon} tone={a.tone} size={26} />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{a.name}</AppText>
            <AppText variant="caption" tone="muted">
              {a.line}
            </AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

function CostArt() {
  const t = useTheme();
  return (
    <View style={[styles.sample, styles.cost, { backgroundColor: t.c.surface }]}>
      <AppText variant="caption" tone="faint">
        Lost to idling today
      </AppText>
      <AppText variant="hero" numeric style={{ color: t.c.warn }}>
        ₹412
      </AppText>
      <View style={[styles.stripe, { backgroundColor: t.c.surfacePressed }]}>
        {[3, 1, 4, 1, 2, 5].map((flex, i) => (
          <View key={i} style={{ flex, backgroundColor: i % 2 ? t.c.warn : t.c.accent }} />
        ))}
      </View>
      <AppText variant="caption" tone="muted">
        Example of a machine’s day
      </AppText>
    </View>
  );
}

const PAGES = [
  { key: 'day', title: 'Your plant’s day', body: 'See what every machine is drawing, shift by shift.' },
  { key: 'alerts', title: 'Alerts you can act on', body: 'Severity, the limit, and how far past it a machine went.' },
  { key: 'cost', title: 'Find wasted energy', body: 'Spot machines that are powered but not working, in rupees.' },
] as const;

export default function OnboardingScreen() {
  const t = useTheme();
  const window = useWindowDimensions();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState({ width: Math.min(window.width, 560), height: 0 });
  const [slide] = useState(() => new Animated.Value(0));
  const last = index === PAGES.length - 1;
  const dial = Math.max(150, Math.min(box.width * 0.72, box.height - 170, 280));

  const finish = () => setPreferences({ onboardingDone: true });

  useEffect(() => {
    Animated.timing(slide, {
      toValue: -index * box.width,
      duration: reduced ? 0 : 320,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [index, box.width, reduced, slide]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (g.dx < -40) setIndex((i) => Math.min(PAGES.length - 1, i + 1));
          else if (g.dx > 40) setIndex((i) => Math.max(0, i - 1));
        },
      }),
    [],
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.c.bg }]}>
      <View style={styles.column}>
        <Row style={styles.top}>
          <Row style={{ gap: space.sm }}>
            <BrandMark size={28} />
            <AppText variant="heading" style={{ fontSize: 18 }}>
              LEM
            </AppText>
          </Row>
          {!last ? <Button variant="ghost" compact label="Skip" onPress={finish} /> : <View style={{ height: 40 }} />}
        </Row>

        <View
          style={styles.viewport}
          onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
          {...pan.panHandlers}>
          <Animated.View
            style={[styles.track, { width: box.width * PAGES.length, transform: [{ translateX: slide }] }]}>
            {PAGES.map((page, i) => (
              <View
                key={page.key}
                style={[styles.page, { width: box.width }]}
                accessibilityElementsHidden={i !== index}
                importantForAccessibility={i === index ? 'yes' : 'no-hide-descendants'}>
                <View style={styles.visual}>
                  {page.key === 'day' ? <ShiftDial size={dial} /> : page.key === 'alerts' ? <AlertsArt /> : <CostArt />}
                </View>
                <View style={styles.copy}>
                  <AppText variant="title" accessibilityRole="header" style={styles.centered}>
                    {page.title}
                  </AppText>
                  <AppText tone="muted" style={styles.centered}>
                    {page.body}
                  </AppText>
                </View>
              </View>
            ))}
          </Animated.View>
        </View>

        <View style={styles.bottom}>
          <Row style={styles.dots}>
            {PAGES.map((p, i) => (
              <View
                key={p.key}
                style={[styles.dot, { backgroundColor: i === index ? t.c.text : t.c.surfacePressed }]}
              />
            ))}
          </Row>
          <Button
            label={last ? 'Get started' : 'Continue'}
            accessibilityHint={`Page ${index + 1} of ${PAGES.length}`}
            onPress={() => (last ? finish() : setIndex(index + 1))}
            style={styles.primary}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  top: { justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.sm },
  viewport: { flex: 1, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
  page: { height: '100%', paddingHorizontal: space.xl },
  visual: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  copy: { gap: space.sm, paddingBottom: space.lg },
  centered: { textAlign: 'center' },
  art: { width: '100%', gap: space.md },
  sample: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.xl, padding: space.lg },
  cost: { flexDirection: 'column', alignItems: 'flex-start', width: '100%' },
  stripe: { flexDirection: 'row', height: 14, width: '100%', borderRadius: 7, overflow: 'hidden' },
  bottom: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.lg },
  dots: { justifyContent: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  primary: { minHeight: 54, borderRadius: 16 },
});
