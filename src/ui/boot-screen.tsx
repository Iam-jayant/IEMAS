/**
 * Branded loading screen between the native splash and the first screen.
 *
 * The native splash (static, from app.config) covers JS start-up and font
 * loading. This screen covers the rest of boot: restoring the session from the
 * keychain, preferences, and the offline cache. It uses the same mark as the
 * app icon, so the hand-off from splash → boot → app is seamless.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useReducedMotion } from './a11y';
import { AppText } from './primitives';
import { space, useTheme } from './theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Same trace as scripts/generate-icons.mjs, in a 120 x 120 box. */
const D = 'M0,94 L24,94 L36,36 L58,36 L66,62 L74,62 L84,26 L103,26';
const LENGTH = 260; // ≥ path length; used for the draw-on dash

export function BrandMark({ size = 72, animate = false }: { size?: number; animate?: boolean }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(animate && !reduced ? 0 : 1));
  useEffect(() => {
    if (!animate || reduced) return;
    const a = Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: false, // strokeDashoffset is not a native-driver prop
    });
    a.start();
    return () => a.stop();
  }, [animate, reduced, progress]);
  const offset = progress.interpolate({ inputRange: [0, 1], outputRange: [LENGTH, 0] });
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="-8 4 130 110">
        <AnimatedPath
          d={D}
          stroke={t.c.accent}
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          strokeDasharray={`${LENGTH}`}
          strokeDashoffset={offset}
        />
        <Circle cx={103} cy={26} r={17} fill={t.c.accent} fillOpacity={0.25} />
        <Circle cx={103} cy={26} r={10} fill={t.c.accent} />
      </Svg>
    </View>
  );
}

export function BootScreen({ message = 'Restoring your session' }: { message?: string }) {
  const t = useTheme();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(id);
  }, []);
  return (
    <View
      style={[styles.root, { backgroundColor: t.c.bg }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Lemken Energy Monitor. ${slow ? 'Taking longer than usual' : message}`}>
      <View style={styles.center}>
        <BrandMark size={96} animate />
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <AppText variant="title">LEM</AppText>
          <AppText variant="caption" tone="faint">
            Lemken Energy Monitor
          </AppText>
        </View>
      </View>
      <AppText variant="mono" tone="faint" style={styles.status} accessibilityLiveRegion="polite">
        {slow ? 'Taking longer than usual' : message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', gap: space.xl },
  status: { position: 'absolute', bottom: space.xxxl * 1.5, fontSize: 12 },
});
