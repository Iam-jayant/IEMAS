import { View } from 'react-native';

import { AppText } from './primitives';
import { font, useTheme } from './theme';

/** Initials from an email: "ravi.k@plant.in" → "RK". */
export function initialsOf(email?: string | null): string {
  if (!email) return '?';
  const name = email.split('@')[0] ?? '';
  const parts = name.split(/[._\-+]+/).filter(Boolean);
  const letters = (parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
  return letters || '?';
}

export function Avatar({ email, size = 40 }: { email?: string | null; size?: number }) {
  const t = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: t.c.accentWash,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <AppText
        style={{ fontFamily: font.display, fontSize: size * 0.38, lineHeight: size * 0.46, color: t.c.accentInk }}>
        {initialsOf(email)}
      </AppText>
    </View>
  );
}
