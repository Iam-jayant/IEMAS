/**
 * Building blocks. The app's structure is native-style grouped lists:
 * a quiet section label, then one inset surface whose rows are separated by
 * hairlines. No nested cards, no pills on every row.
 *
 * Every interactive element meets the 44pt hit target and has a role + label.
 */
import * as Haptics from 'expo-haptics';
import { Children, Fragment, isValidElement, type ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { getPreferences } from '@/state/preferences';
import { ChevronRight } from '@/ui/icons';

import { speak, useReducedMotion, useTextScale } from './a11y';
import { Icon } from './icon';
import { HIT, font, hairline, radius, space, toneColor, type, useTheme, type Tone } from './theme';

type Variant = keyof typeof type;

/** Apply the in-app text size on top of the OS size. */
export function scaled<T extends { fontSize: number; lineHeight: number }>(style: T, f: number): T {
  return f === 1
    ? style
    : { ...style, fontSize: Math.round(style.fontSize * f), lineHeight: Math.round(style.lineHeight * f) };
}
export type TextTone = 'default' | 'muted' | 'faint' | 'accent' | 'ok' | 'warn' | 'critical';

export function AppText({
  variant = 'body',
  tone = 'default',
  numeric,
  style,
  ...rest
}: TextProps & {
  variant?: Variant;
  tone?: TextTone;
  /** Tabular figures: live numbers keep their width as they change. */
  numeric?: boolean;
}) {
  const t = useTheme();
  const scale = useTextScale();
  const color = {
    default: t.c.text,
    muted: t.c.textMuted,
    faint: t.c.textFaint,
    accent: t.c.accentInk,
    ok: t.c.ok,
    warn: t.c.warn,
    critical: t.c.critical,
  }[tone];
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      accessibilityLabel={speak(rest.accessibilityLabel)}
      style={[scaled(type[variant], scale), { color }, numeric && styles.numeric, style]}
    />
  );
}

export function tap(kind: 'light' | 'medium' = 'light') {
  if (Platform.OS === 'web' || !getPreferences().hapticsEnabled) return;
  void Haptics.impactAsync(kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  accessibilityHint,
  style,
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const t = useTheme();
  const inactive = disabled || loading;
  const scale = useTextScale();
  const reduced = useReducedMotion();
  const bg = {
    primary: t.c.accent,
    secondary: t.c.surfaceRaised,
    ghost: 'transparent',
    danger: t.c.surfaceRaised,
  }[variant];
  const fg = {
    primary: t.c.accentText,
    secondary: t.c.text,
    ghost: t.c.accentInk,
    danger: t.c.critical,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        variant === 'ghost' && styles.buttonGhost,
        {
          backgroundColor: bg,
          borderColor: variant === 'secondary' || variant === 'danger' ? t.c.border : 'transparent',
          opacity: inactive ? 0.45 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed && !inactive && !reduced ? 0.98 : 1 }],
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[scaled(type.label, scale), { color: fg, fontFamily: font.semibold, textAlign: 'center' }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** 8px status dot. Status colour lives here, not on whole rows. */
export function Dot({ tone, size = 8 }: { tone: Tone; size?: number }) {
  const t = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: toneColor(t, tone).fg }} />;
}

/**
 * The signature: a teal dot with a faint ring, shown only next to values that
 * are actually streaming.
 */
export function LiveDot() {
  const t = useTheme();
  return (
    <View accessibilityLabel="Live" style={[styles.liveRing, { backgroundColor: t.c.accentWash }]}>
      <View style={[styles.liveCore, { backgroundColor: t.c.accent }]} />
    </View>
  );
}

/** Quiet status: dot + text. Replaces coloured pills. */
export function Status({ label, tone }: { label: string; tone: Tone }) {
  const t = useTheme();
  const scale = useTextScale();
  return (
    <View style={styles.status} accessibilityLabel={label}>
      <Dot tone={tone} size={6} />
      <Text style={[scaled(type.caption, scale), { color: tone === 'muted' ? t.c.textFaint : toneColor(t, tone).fg }]}>
        {label}
      </Text>
    </View>
  );
}
/** @deprecated kept for older call sites; same as Status. */
export const Pill = ({ label, tone }: { label: string; tone: Tone; style?: StyleProp<ViewStyle> }) => (
  <Status label={label} tone={tone} />
);
export type PillTone = Tone;

/** Section = quiet label + content. Space between sections > inside them. */
export function Section({
  title,
  action,
  children,
  footer,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  footer?: string;
}) {
  return (
    <View style={styles.section}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          {title ? (
            <AppText variant="label" tone="faint" accessibilityRole="header">
              {title}
            </AppText>
          ) : (
            <View />
          )}
          {action}
        </View>
      ) : null}
      {children}
      {footer ? (
        <AppText variant="caption" tone="faint" style={styles.sectionFooter}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

/** One inset surface; hairlines are drawn between its direct children. */
export function Group({
  children,
  style,
  inset = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  inset?: boolean;
}) {
  const t = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View
      style={[
        styles.group,
        { backgroundColor: t.c.surface, borderColor: t.c.border },
        inset && { padding: space.lg },
        style,
      ]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {i > 0 && !inset ? <View style={[styles.divider, { backgroundColor: t.c.border }]} /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

/**
 * One row of a grouped surface inside a virtualised list (FlashList), where a
 * wrapping <Group> is not possible: each item draws its own slice.
 */
export function GroupItem({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  const t = useTheme();
  const first = index === 0;
  const last = index === count - 1;
  return (
    <View
      style={{
        backgroundColor: t.c.surface,
        borderColor: t.c.border,
        borderLeftWidth: hairline,
        borderRightWidth: hairline,
        borderTopWidth: first ? hairline : 0,
        borderBottomWidth: last ? hairline : 0,
        borderTopLeftRadius: first ? radius.lg : 0,
        borderTopRightRadius: first ? radius.lg : 0,
        borderBottomLeftRadius: last ? radius.lg : 0,
        borderBottomRightRadius: last ? radius.lg : 0,
        overflow: 'hidden',
      }}>
      {!first ? <View style={[styles.divider, { backgroundColor: t.c.border }]} /> : null}
      {children}
    </View>
  );
}

/** Standard list row. Left slot holds a dot or icon in a fixed-width column. */
export function ListRow({
  title,
  subtitle,
  left,
  right,
  onPress,
  chevron,
  accessibilityLabel,
  dim,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  accessibilityLabel?: string;
  dim?: boolean;
}) {
  const t = useTheme();
  const scale = useTextScale();
  const body = (
    <>
      {left ? <View style={styles.rowLeft}>{left}</View> : null}
      <View style={styles.rowMain}>
        {typeof title === 'string' ? (
          <AppText variant="label" numberOfLines={scale > 1 ? 3 : 1} style={{ color: t.c.text }}>
            {title}
          </AppText>
        ) : (
          title
        )}
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <AppText variant="caption" tone="faint" numberOfLines={scale > 1 ? 4 : 1}>
              {subtitle}
            </AppText>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {right ? <View style={styles.rowRight}>{right}</View> : null}
      {chevron ? <Icon as={ChevronRight} tone="faint" size={16} /> : null}
    </>
  );
  if (!onPress) {
    return (
      <View
        style={[styles.row, dim && { opacity: 0.55 }]}
        accessible={!!accessibilityLabel}
        accessibilityLabel={speak(accessibilityLabel)}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speak(accessibilityLabel)}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? t.c.surfacePressed : 'transparent' },
        dim && { opacity: 0.55 },
      ]}>
      {body}
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  hint,
  style,
  left,
  ...input
}: TextInputProps & {
  label?: string;
  error?: string | null;
  hint?: string;
  style?: StyleProp<TextStyle>;
  left?: ReactNode;
}) {
  const t = useTheme();
  const scale = useTextScale();
  return (
    <View style={{ gap: space.sm }}>
      {label ? (
        <AppText variant="label" tone="faint">
          {label}
        </AppText>
      ) : null}
      <View
        style={[styles.inputWrap, { backgroundColor: t.c.surface, borderColor: error ? t.c.critical : t.c.border }]}>
        {left ? <View style={{ marginRight: space.sm }}>{left}</View> : null}
        <TextInput
          accessibilityLabel={label ?? input.placeholder}
          placeholderTextColor={t.c.textFaint}
          style={[
            styles.input,
            scaled(type.body, scale),
            { color: t.c.text },
            Platform.OS === 'web' && styles.webInput,
            style,
          ]}
          {...input}
        />
      </View>
      {error ? (
        <AppText variant="caption" tone="critical" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="faint">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** iOS segmented control: one thumb that slides to the selection. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  compact,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel: string;
  compact?: boolean;
}) {
  const t = useTheme();
  const scale = useTextScale();
  const reduced = useReducedMotion();
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(index));
  useEffect(() => {
    Animated.timing(slide, { toValue: index, duration: reduced ? 0 : 220, useNativeDriver: false }).start();
  }, [index, reduced, slide]);
  const segment = width ? (width - 4) / options.length : 0;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { backgroundColor: t.c.surface }]}>
      {segment ? (
        <Animated.View
          style={[
            styles.thumb,
            {
              width: segment,
              backgroundColor: t.c.surfacePressed,
              transform: [{ translateX: Animated.multiply(slide, segment) }],
            },
          ]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (!selected) {
                tap();
                onChange(o.value);
              }
            }}
            style={[styles.segment, compact && styles.segmentCompact]}>
            <Text
              numberOfLines={1}
              style={[
                scaled(compact ? type.mono : type.label, scale),
                { color: selected ? t.c.text : t.c.textFaint },
                selected && !compact && { fontFamily: font.semibold },
              ]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.flexRow, style]}>{children}</View>;
}

export function Divider() {
  const t = useTheme();
  return <View style={[styles.divider, { backgroundColor: t.c.border, marginLeft: 0 }]} />;
}

/** Label / value row inside a Group. Values are mono, right aligned. */
export function KeyValue({ label, value, tone }: { label: string; value: string; tone?: 'critical' | 'warn' }) {
  return (
    <View style={styles.kv} accessible accessibilityLabel={speak(`${label}: ${value}`)}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <AppText variant="mono" numeric tone={tone ?? 'default'} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </AppText>
    </View>
  );
}

/** Platform switch in IEMAS colours. */
export function Toggle({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={(v) => {
        tap();
        onChange(v);
      }}
      disabled={disabled}
      trackColor={{ true: t.c.accent, false: t.c.surfacePressed }}
      thumbColor={Platform.OS === 'android' ? t.c.text : undefined}
      {...(Platform.OS === 'web' ? ({ activeThumbColor: t.c.text } as object) : {})}
    />
  );
}

/** @deprecated use Group. */
export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  return (
    <Group inset={padded} style={style}>
      {children}
    </Group>
  );
}

const styles = StyleSheet.create({
  numeric: { fontVariant: ['tabular-nums'] },
  button: {
    minHeight: 48,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: hairline,
  },
  buttonCompact: { minHeight: 40, paddingHorizontal: space.lg },
  buttonGhost: { paddingHorizontal: space.sm, minHeight: HIT },
  liveRing: { width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  liveCore: { width: 6, height: 6, borderRadius: 3 },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  section: { gap: space.sm },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xs,
    minHeight: 24,
  },
  sectionFooter: { paddingHorizontal: space.xs },
  group: { borderRadius: radius.lg, overflow: 'hidden' },
  divider: { height: hairline, marginLeft: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 60,
  },
  rowLeft: { width: 20, alignItems: 'center' },
  rowMain: { flex: 1, gap: space.xxs },
  rowRight: { alignItems: 'flex-end', gap: space.xxs },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: hairline,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minHeight: 46 },
  webInput: { outlineStyle: 'none' } as never,
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 2 },
  thumb: { position: 'absolute', top: 2, bottom: 2, left: 2, borderRadius: radius.md - 2 },
  segment: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segmentCompact: { minHeight: 32 },
  flexRow: { flexDirection: 'row', alignItems: 'center' },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    minHeight: 48,
  },
});
