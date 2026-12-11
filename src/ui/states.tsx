/**
 * Loading / empty / error states. Every data screen renders exactly one of:
 * skeleton (first load), error (no cached data), empty, or content (possibly
 * with a stale-data banner). See docs/EDGE_CASES.md.
 */
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type DimensionValue } from 'react-native';

import { userMessage } from '@/lib/errors';

import { useReducedMotion } from './a11y';

import { AppText, Button } from './primitives';
import { radius, space, useTheme } from './theme';

export function Skeleton({ height = 16, width = '100%' }: { height?: number; width?: DimensionValue }) {
  const t = useTheme();
  // Lazy state, not a ref read during render (React Compiler rule): created once.
  const [opacity] = useState(() => new Animated.Value(0.5));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return; // static placeholder when the user asked for less motion
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduced]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, width, borderRadius: radius.sm, backgroundColor: t.c.border, opacity }}
    />
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ gap: space.sm }}>
          <Skeleton height={18} width="60%" />
          <Skeleton height={14} width="35%" />
        </View>
      ))}
    </View>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.center} accessibilityRole="summary">
      <AppText variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" style={{ textAlign: 'center' }}>
          {body}
        </AppText>
      ) : null}
      {action ? <Button variant="secondary" compact label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, retrying }: { error: unknown; onRetry?: () => void; retrying?: boolean }) {
  const m = userMessage(error);
  return (
    <View style={styles.center} accessibilityRole="alert">
      <AppText variant="heading" style={{ textAlign: 'center' }}>
        {m.title}
      </AppText>
      <AppText tone="muted" style={{ textAlign: 'center' }}>
        {m.body}
      </AppText>
      {onRetry ? <Button variant="secondary" compact label="Try again" onPress={onRetry} loading={retrying} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    paddingHorizontal: space.xl,
  },
});
