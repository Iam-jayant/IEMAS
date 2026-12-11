import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { logger } from '@/lib/logger';

import { AppText, Button } from './primitives';
import { space, themeFor } from './theme';

/**
 * Last line of defence: a render error shows a recovery screen and is
 * reported, instead of a white screen (release) or red box (dev).
 * Uses static theme tokens because hooks are unavailable in the fallback.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    logger.error('render', error, { componentStack: info.componentStack ?? undefined });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    const t = themeFor('dark');
    return (
      <View style={[styles.root, { backgroundColor: t.c.bg }]} accessibilityRole="alert">
        <AppText variant="title" style={{ color: t.c.text }}>
          Something broke
        </AppText>
        <AppText style={{ color: t.c.textMuted, textAlign: 'center' }}>
          The error has been logged. Your data is safe; reloading the screen usually fixes this.
        </AppText>
        <Button label="Reload" onPress={() => this.setState({ error: null })} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
});
