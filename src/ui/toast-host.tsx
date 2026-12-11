import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dismissToast, useToasts, type ToastTone } from '@/state/toasts';
import { ChevronRight } from '@/ui/icons';

import { Icon } from './icon';
import { AppText, Dot } from './primitives';
import { hairline, radius, space, useTheme } from './theme';

const toneMap: Record<ToastTone, 'critical' | 'warn' | 'ok' | 'info'> = {
  critical: 'critical',
  warning: 'warn',
  success: 'ok',
  info: 'info',
};

/** Compact banners: a status dot, one line of title, optional body. */
export function ToastHost() {
  const toasts = useToasts();
  const insets = useSafeAreaInsets();
  const t = useTheme();
  if (!toasts.length) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + space.sm }]}>
      {toasts.map((toast) => (
        <Pressable
          key={toast.id}
          accessibilityRole="alert"
          accessibilityLabel={`${toast.title}. ${toast.body ?? ''}`}
          onPress={() => {
            dismissToast(toast.id);
            if (toast.href) router.push(toast.href as never);
          }}
          style={({ pressed }) => [
            styles.toast,
            { backgroundColor: pressed ? t.c.surfacePressed : t.c.surfaceRaised, borderColor: t.c.border },
          ]}>
          <Dot tone={toneMap[toast.tone]} />
          <View style={{ flex: 1 }}>
            <AppText variant="label" numberOfLines={1}>
              {toast.title}
            </AppText>
            {toast.body ? (
              <AppText variant="caption" tone="faint" numberOfLines={1}>
                {toast.body}
              </AppText>
            ) : null}
          </View>
          {toast.href ? <Icon as={ChevronRight} tone="faint" size={16} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.lg, right: space.lg, gap: space.sm, zIndex: 100 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: hairline,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
