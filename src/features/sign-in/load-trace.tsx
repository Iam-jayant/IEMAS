/**
 * The sign-in screen's one illustration: a shift's plant load drawing itself
 * from left to right, ending on the live dot. Decorative, so hidden from
 * screen readers; with reduced motion it appears already drawn.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { useReducedMotion } from '@/ui/a11y';
import { useTheme } from '@/ui/theme';

/** Quiet night, shift start, two machining blocks with a lunch dip. 400 x 160 box. */
const LINE =
  'M0,132 C22,128 40,136 62,130 C74,126 80,60 96,54 C118,46 132,66 152,58 C168,52 176,50 190,56 ' +
  'C200,62 204,102 218,104 C232,106 236,50 252,44 C272,36 290,58 310,48 C330,40 346,46 362,34';
const AREA = `${LINE} L362,160 L0,160 Z`;
const END = { x: 362, y: 34 };

export function LoadTrace() {
  const t = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [reveal] = useState(() => new Animated.Value(0));
  const [dot] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!width) return;
    if (reduced) {
      reveal.setValue(1);
      dot.setValue(1);
      return;
    }
    const animation = Animated.sequence([
      Animated.timing(reveal, {
        toValue: 1,
        duration: 1100,
        delay: 150,
        easing: Easing.bezier(0.3, 0, 0.2, 1),
        useNativeDriver: false,
      }),
      Animated.spring(dot, { toValue: 1, friction: 5, useNativeDriver: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [width, reduced, reveal, dot]);

  const height = width * 0.4;
  return (
    <View aria-hidden style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width ? (
        <View style={{ height }}>
          <Animated.View
            style={[styles.clip, { width: reveal.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }]}>
            <Svg width={width} height={height} viewBox="0 0 400 160">
              <Defs>
                <LinearGradient id="load" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={t.c.accent} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={t.c.accent} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Path d={AREA} fill="url(#load)" />
              <Path d={LINE} fill="none" stroke={t.c.accent} strokeWidth={2.5} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Animated.View
            style={[
              styles.ring,
              {
                left: (END.x / 400) * width - 11,
                top: (END.y / 160) * height - 11,
                backgroundColor: t.c.accentWash,
                opacity: dot,
                transform: [{ scale: dot }],
              },
            ]}>
            <View style={[styles.core, { backgroundColor: t.c.accent }]} />
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  clip: { overflow: 'hidden', height: '100%' },
  ring: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: { width: 9, height: 9, borderRadius: 5 },
});
