/**
 * Sign-in input: filled, 56 px tall, with the label floating inside the field
 * the way native account screens do it. 16 px text so iOS Safari does not zoom
 * the page on focus.
 */
import { useEffect, useState, type Ref } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { useReducedMotion } from '@/ui/a11y';
import { Icon } from '@/ui/icon';
import { Eye, EyeOff, type LucideIcon } from '@/ui/icons';
import { AppText } from '@/ui/primitives';
import { font, motion, radius, space, useTheme } from '@/ui/theme';

export function AuthField({
  label,
  icon,
  error,
  secure,
  inputRef,
  value,
  onFocus,
  onBlur,
  ...input
}: TextInputProps & {
  label: string;
  icon: LucideIcon;
  error?: string | null;
  secure?: boolean;
  inputRef?: Ref<TextInputInstance>;
  value: string;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const raised = focused || value.length > 0;
  const [lift] = useState(() => new Animated.Value(raised ? 1 : 0));

  useEffect(() => {
    Animated.timing(lift, {
      toValue: raised ? 1 : 0,
      duration: reduced ? 0 : motion.fast,
      useNativeDriver: false,
    }).start();
  }, [raised, reduced, lift]);

  const borderColor = error ? t.c.critical : focused ? t.c.accent : 'transparent';

  return (
    <View style={{ gap: space.xs }}>
      <View style={[styles.box, { backgroundColor: t.c.surfacePressed, borderColor }]}>
        <Icon as={icon} tone={focused ? 'accent' : 'faint'} size={18} />
        <View style={styles.body}>
          <Animated.Text
            aria-hidden
            numberOfLines={1}
            style={[
              styles.label,
              {
                color: t.c.textFaint,
                top: lift.interpolate({ inputRange: [0, 1], outputRange: [17, 7] }),
                fontSize: lift.interpolate({ inputRange: [0, 1], outputRange: [16, 11] }),
              },
            ]}>
            {label}
          </Animated.Text>
          <TextInput
            ref={inputRef}
            accessibilityLabel={label}
            value={value}
            secureTextEntry={secure ? hidden : false}
            selectionColor={t.c.accent}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={[
              styles.input,
              { color: t.c.text },
              // Browser autofill and password extensions recolour filled inputs
              // (black text on our dark field). The inline fill colour wins.
              Platform.OS === 'web' && [
                styles.webInput,
                { WebkitTextFillColor: t.c.text, caretColor: t.c.accent } as object,
              ],
            ]}
            {...input}
          />
        </View>
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden((h) => !h)}
            hitSlop={8}
            style={styles.eye}>
            <Icon as={hidden ? Eye : EyeOff} tone="faint" size={18} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="critical" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  body: { flex: 1, height: '100%' },
  label: { position: 'absolute', left: 0, right: 0, fontFamily: font.body, pointerEvents: 'none' },
  input: { flex: 1, paddingTop: 18, paddingBottom: 2, paddingHorizontal: 0, fontFamily: font.body, fontSize: 16 },
  webInput: { outlineStyle: 'none', backgroundColor: 'transparent' } as never,
  eye: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
});
